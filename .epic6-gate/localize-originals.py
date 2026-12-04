"""Localize archived Playwright recordings without changing the recorder originals."""
import argparse, hashlib, json, os, re, shutil, zipfile
from pathlib import Path, PurePosixPath

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('archive',type=Path)
parser.add_argument('out',type=Path)
parser.add_argument('revision')
args=parser.parse_args()
if not re.fullmatch('[0-9a-f]{40}',args.revision): raise ValueError('Expected full frozen QA revision')
out=args.out.resolve()
out.mkdir(parents=True,exist_ok=False)
with zipfile.ZipFile(args.archive) as bundle:
    for item in bundle.infolist():
        part=PurePosixPath(item.filename)
        if part.is_absolute() or '..' in part.parts: raise ValueError('Unexpected archive member')
        if item.is_dir(): continue
        dest=out.joinpath(*part.parts)
        dest.parent.mkdir(parents=True,exist_ok=True)
        with bundle.open(item) as source, dest.open('xb') as target: shutil.copyfileobj(source,target)
meta=json.loads((out/'manifest.json').read_text())
if meta['revision']!=args.revision or set(meta['criteria'])!={'1','2','3'}: raise ValueError('Wrong source or criteria')
raw=(out/'results.json').read_bytes()
(out/'results.original.json').write_bytes(raw)
report=json.loads(raw)
root=PurePosixPath(meta['originalRoot'])
expected={}
for key,c in meta['criteria'].items():
    if c['status']!='passed' or len(c['files'])!=2: raise ValueError('Missing passed originals for '+key)
    for name,digest in c['files'].items():
        media=out/name
        if media.suffix not in {'.webm','.mp4'} or hashlib.sha256(media.read_bytes()).hexdigest()!=digest:
            raise ValueError('Recorded file differs: '+name)
        expected[str(root/name)]=name
seen=set()
def translate(records):
    for suite in records:
        for spec in suite.get('specs',[]):
            for test in spec.get('tests',[]):
                for result in test.get('results',[]):
                    for attachment in result.get('attachments',[]):
                        old=attachment.get('path')
                        if attachment.get('name')=='video' and old:
                            if old not in expected: raise ValueError('Attachment differs from original manifest')
                            attachment['path']=str(out/expected[old])
                            seen.add(expected[old])
        translate(suite.get('suites',[]))
translate(report['suites'])
if len(seen)!=3:raise ValueError('Expected 3 original WebM paths')
(out/'results.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print('Verified the three criterion films and their three matching WebM originals at',args.revision)
