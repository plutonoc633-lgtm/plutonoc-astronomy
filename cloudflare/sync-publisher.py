from pathlib import Path
root = Path(__file__).resolve().parents[1]
source = (root / 'cloudfunctions/plutonoc-content-publisher/index.js').read_text('utf-8')
constants = 'const repository = ' + source.split('const repository = ', 1)[1].split('function callerUid', 1)[0]
constants = '\n'.join(line for line in constants.splitlines() if 'administratorUid' not in line)
service = 'async function githubRequest' + source.split('async function githubRequest',1)[1].split('exports.main',1)[0]
service = service.replace('${githubToken()}', '${token}').replace("      Accept: 'application/vnd.github+json',", "      Accept: 'application/vnd.github+json',\n      'User-Agent': 'PlutonoC Studio',")
handler = source.split("    const action = String", 1)[1].rsplit('};', 1)[0]
import sys
generated = (
    "// Generated from the existing CloudBase publisher by cloudflare/sync-publisher.py.\n"
    "import runtime from '../cloudfunctions/plutonoc-content-publisher/content-runtime.js';\n"
    "const { normalizeDetails, galleryRuntime, videoRuntime, applyHomepageImages } = runtime;\n"
    + constants + "\n\n"
    + "export function createPublisher(token, fetch = globalThis.fetch.bind(globalThis)) {\n"
    + '\n'.join('  '+line if line else '' for line in service.rstrip().splitlines())
    + "\n\n  return async event => {\n  try {\n"
    + "    if (!token) throw new PublisherError('CONFIG_REQUIRED', '发布服务尚未配置 GitHub 凭据');\n"
    + "    const action = String" + handler.rstrip() + "\n  };\n}\n"
)
destination = root / 'cloudflare/publisher.generated.mjs'
if '--check' in sys.argv:
    assert destination.read_text('utf-8') == generated, 'Worker publisher is out of date'
else:
    destination.write_text(generated, encoding='utf-8', newline='\n')
