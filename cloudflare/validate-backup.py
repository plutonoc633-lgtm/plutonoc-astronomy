"""Validate a CloudBase export against the new schema, optionally stage a private import."""
from argparse import ArgumentParser
from collections import Counter
import json
from pathlib import Path
import re
import sqlite3

parser = ArgumentParser(description=__doc__)
parser.add_argument('backup', type=Path)
parser.add_argument('--sql', type=Path, help='Write a private import file after validation')
options = parser.parse_args()
columns = {
    'messages': '_id nickname body fingerprint status createdAt publishedAt reply revision'.split(),
    'events': '_id visitor session kind key target entry title at day receivedAt device source test'.split(),
}
sources = {'messages': 'plutonoc_guestbook_messages', 'events': 'plutonoc_analytics_events'}

def load(path):
    raw = path.read_text('utf-8-sig').strip()
    if not raw:
        return []
    return json.loads(raw) if raw.startswith('[') else [json.loads(line) for line in raw.splitlines()]

def values(row, fields, table):
    if not isinstance(row, dict) or not re.fullmatch('[a-f0-9]{64}', row.get('_id', '')):
        raise ValueError('Invalid record identifier')
    if table == 'messages' and row['status'] != 'deleted':
        if any(not isinstance(row.get(key), str) for key in ('nickname', 'body', 'reply', 'fingerprint')):
            raise ValueError('Message fields incomplete')
        if any(type(row.get(key)) is not int for key in ('createdAt', 'publishedAt', 'revision')):
            raise ValueError('Message metadata incomplete')
    if table == 'events' and type(row.get('test', False)) is not bool:
        raise ValueError('Invalid test-traffic marker')
    return tuple(int(row.get('test', False)) if key == 'test' else row.get(key) for key in fields)

schema = Path(__file__).parent / 'migrations' / '0001_initial.sql'
with sqlite3.connect(':memory:') as db:
    db.executescript(schema.read_text('utf-8'))
    for table, source in sources.items():
        paths = list(options.backup.glob(f'*{source}*.json'))
        if len(paths) != 1:
            raise ValueError(f'Expected exactly one {source} export')
        rows = load(paths[0])
        fields = columns[table]
        db.executemany(f"INSERT INTO {table} ({','.join(fields)}) VALUES ({','.join('?' for _ in fields)})",
                       (values(row, fields, table) for row in rows))
        actual = db.execute(f'SELECT COUNT(*) FROM {table}').fetchone()[0]
        assert actual == len(rows)
        print(table, actual, dict(Counter(row.get('status', 'event') for row in rows)))
    if options.sql:
        # Serialize SQLite-quoted SQL and keep it beside the protected backup.
        if options.sql.resolve().parent != options.backup.resolve():
            raise ValueError('The private SQL must stay in the backup directory')
        lines = (line for line in db.iterdump() if line.startswith(('INSERT INTO "messages"', 'INSERT INTO "events"')))
        with options.sql.open('x', encoding='utf-8', newline='\n') as destination:
            for line in lines:
                destination.write(line.replace('INSERT INTO', 'INSERT OR IGNORE INTO', 1) + '\n')
