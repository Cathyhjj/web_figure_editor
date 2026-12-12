import base64
from contextlib import redirect_stdout, redirect_stderr
import io
import json
from pathlib import Path
import shlex
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from figure_cli import main, compact_result, read_arguments
from figure_mcp import EditorClient, TOOLS, validate


class AuthoringTests(unittest.TestCase):
    def test_setup_commands_run_from_any_directory_and_quote_custom_paths(self):
        with tempfile.TemporaryDirectory() as directory:
            repo = Path(directory, "Researcher's figure editor")
            images = Path(directory, 'plots & figures')
            images.mkdir()
            exports = Path(directory, 'article exports')
            output = io.StringIO()
            with patch('figure_cli.REPO_DIR', repo), patch('figure_cli.EditorClient', side_effect=AssertionError('offline')), redirect_stdout(output):
                self.assertEqual(main(['--port', '8767', '--asset-root', str(images), '--output-dir', str(exports), 'setup']), 0)
            commands = json.loads(output.getvalue())
            self.assertEqual(commands['editorUrl'], 'http://127.0.0.1:8767/')
            self.assertEqual(shlex.split(commands['startServer']), [sys.executable, str(repo / 'server.py'), '--port', '8767'])
            adapter = [sys.executable, str(repo / 'figure_mcp.py'), '--port', '8767', '--asset-root', str(images.resolve()), '--output-dir', str(exports.resolve())]
            self.assertEqual(shlex.split(commands['register']['codex']), ['codex', 'mcp', 'add', 'figure_editor', '--', *adapter])
            self.assertEqual(shlex.split(commands['register']['claude']), ['claude', 'mcp', 'add', '--transport', 'stdio', 'figure_editor', '--', *adapter])
            self.assertFalse(exports.exists())

    def test_sessions_reports_next_steps_without_contacting_a_page(self):
        for sessions, hint in [([], 'http://127.0.0.1:8899/'), ([{'sessionId': 'one'}, {'sessionId': 'two'}], 'get_state')]:
            with self.subTest(sessions=sessions), patch('figure_cli.EditorClient') as client, redirect_stdout(io.StringIO()) as output:
                client.return_value.origin = 'http://127.0.0.1:8899'
                client.return_value.call.return_value = {'structuredContent': {'sessions': sessions}, 'content': []}
                self.assertEqual(main(['--port', '8899', 'sessions']), 0)
                report = json.loads(output.getvalue())
                self.assertEqual(report['result']['sessions'], sessions)
                self.assertIn(hint, report['nextStep'])
                client.return_value.call.assert_called_once_with('figure_sessions', {})
        with patch('figure_cli.EditorClient') as client, redirect_stderr(io.StringIO()) as errors:
            client.return_value.origin = 'http://127.0.0.1:8899'
            client.return_value.call.side_effect = ValueError('Bridge unreachable.')
            self.assertEqual(main(['--port', '8899', 'sessions']), 1)
            self.assertIn('http://127.0.0.1:8899/', json.loads(errors.getvalue())['error'])

    def test_schema_supports_editable_authoring_and_rejects_invalid_fields_before_network(self):
        schema = next(t['inputSchema'] for t in TOOLS if t['name'] == 'figure_batch_edit')
        batch = {'sessionId': 's', 'expectedRevision': '1:0', 'operations': [
            {'op': 'add_slide', 'slideId': 'new-slide', 'name': 'Editable', 'canvas': {'width': 720, 'height': 360}},
            {'op': 'add_shape', 'slideId': 'new-slide', 'shapeType': 'arrow', 'properties': {'height': 0, 'stroke': '#123456'}},
            {'op': 'set_slide', 'slideId': 'new-slide', 'canvas': {'background': '#ffffff'}},
        ]}
        validate(batch, schema)
        client = EditorClient(1, '/tmp/unused')
        for op in [
            {'op': 'add_slide', 'slideId': '../bad'},
            {'op': 'add_shape', 'slideId': 's', 'shapeType': 'script'},
            {'op': 'set_slide', 'slideId': 's', 'canvas': {'width': 0}},
            {'op': 'add_shape', 'slideId': 's', 'shapeType': 'rect', 'properties': {'onclick': 'bad'}},
        ]:
            with self.subTest(op=op), self.assertRaises(ValueError), patch.object(client, 'request', side_effect=AssertionError('must not connect')):
                client.call('figure_batch_edit', {**batch, 'operations': [op]})

    def test_operation_schemas_have_unique_required_discriminators(self):
        schema = next(t['inputSchema'] for t in TOOLS if t['name'] == 'figure_batch_edit')
        branches = schema['properties']['operations']['items']['oneOf']
        self.assertTrue(all('op' in branch['required'] for branch in branches))
        self.assertEqual(len({branch['properties']['op']['const'] for branch in branches}), len(branches))

    def test_preview_and_edit_validate_the_exact_operation_before_connecting(self):
        client = EditorClient(1, '/tmp/unused')
        batch = {'sessionId': 's', 'expectedRevision': '1:0'}
        text = {'op': 'add_text', 'slideId': 's'}
        update = {'op': 'set', 'slideId': 's', 'itemIds': ['a']}
        valid = [
            {**text, 'properties': {'text': '', 'fontFamily': 'x' * 200, 'name': 'x' * 1000,
                                    'fontSize': 1, 'fontStyle': 'oblique', 'align': 'center', 'opacity': 0}},
            {**update, 'properties': {'fontSize': 2000, 'opacity': 1}},
            {**update, 'properties': {'fill': '#123456'}},
            {'op': 'add_shape', 'slideId': 's', 'shapeType': 'line', 'properties': {'width': 0}},
            {'op': 'set_slide', 'slideId': 's', 'name': 'Renamed'},
        ]
        invalid = [
            ({'op': []}, '.op'), ({'op': 'unknown'}, '.op'),
            ({'op': 'add_text', 'properties': {'text': 'a'}}, '.slideId'),
            ({'op': 'set_slide', 'slideId': 's'}, 'name, canvas'),
            ({**update, 'properties': {}}, '.properties'),
            ({**text, 'properties': {}}, '.properties'),
            ({**update, 'properties': {'opacity': 1.01}}, '.properties.opacity'),
            ({**update, 'itemIds': ['a', 42], 'properties': {'opacity': 1}}, '.itemIds[1]'),
        ]
        for key, value in [('stroke', '#123456'), ('fill', '#123456'), ('opacity', -1), ('name', 'x' * 1001),
                           ('fontSize', 0), ('fontSize', 2001), ('fontFamily', 'x' * 201),
                           ('align', 'justify'), ('fontStyle', 'bold')]:
            invalid.append(({**text, 'properties': {key: value}}, key))
        for tool in ('figure_preview_batch', 'figure_batch_edit'):
            schema = next(t['inputSchema'] for t in TOOLS if t['name'] == tool)
            validate({**batch, 'operations': valid}, schema)
            with patch.object(client, 'request', side_effect=AssertionError('must not connect')):
                for op, field in invalid:
                    with self.subTest(tool=tool, field=field):
                        with self.assertRaises(ValueError) as error:
                            client.call(tool, {**batch, 'operations': [valid[0], op]})
                        self.assertIn('arguments.operations[1]', str(error.exception))
                        self.assertIn(field, str(error.exception))

    def test_tools_are_discoverable_offline_and_unknown_tools_fail(self):
        output, errors = io.StringIO(), io.StringIO()
        with redirect_stdout(output), patch('figure_cli.EditorClient', side_effect=AssertionError('offline')):
            self.assertEqual(main(['tools', 'batch_edit']), 0)
        self.assertEqual(json.loads(output.getvalue())['tools'][0]['name'], 'figure_batch_edit')
        with redirect_stderr(errors):
            self.assertEqual(main(['tools', 'missing']), 1)
        self.assertFalse(json.loads(errors.getvalue())['ok'])

    def test_cli_forwards_exact_revision_once_and_reports_failures(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory, 'arguments.json')
            args = {'sessionId': 's', 'expectedRevision': '3:7', 'destination': 'draft'}
            path.write_text(json.dumps(args))
            output = io.StringIO()
            with patch('figure_cli.EditorClient') as client, redirect_stdout(output):
                client.return_value.call.return_value = {'structuredContent': {'saved': True}, 'content': [], 'isError': False}
                self.assertEqual(main(['call', 'save', '--args', str(path)]), 0)
                client.return_value.call.assert_called_once_with('figure_save', args)
            self.assertTrue(json.loads(output.getvalue())['result']['saved'])
            errors = io.StringIO()
            with patch('figure_cli.EditorClient') as client, redirect_stderr(errors):
                client.return_value.call.side_effect = ValueError('Read state before retrying.')
                self.assertEqual(main(['call', 'save', '--args', str(path)]), 1)
                self.assertEqual(client.return_value.call.call_count, 1)
            self.assertIn('Read state', json.loads(errors.getvalue())['error'])

    def test_preview_files_are_unique_and_json_contains_no_base64(self):
        data = b'\x89PNG\r\n\x1a\nsynthetic'
        reply = {'structuredContent': {'renderedRevision': '1:2'}, 'content': [
            {'type': 'image', 'data': base64.b64encode(data).decode(), 'mimeType': 'image/png'}]}
        with tempfile.TemporaryDirectory() as directory:
            first = compact_result(reply, directory)
            second = compact_result(reply, directory)
            path = first['images'][0]['path']
            self.assertNotEqual(path, second['images'][0]['path'])
            self.assertEqual(Path(path).read_bytes(), data)
            self.assertNotIn(base64.b64encode(data).decode(), json.dumps(first))
            for value in ['[]', '{"x": NaN}', ' ' * (1024 * 1024 + 1)]:
                args = Path(directory, 'args.json'); args.write_text(value)
                with self.assertRaises(ValueError):
                    read_arguments(str(args))


if __name__ == '__main__':
    unittest.main()
