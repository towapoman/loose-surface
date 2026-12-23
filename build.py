"""Packs src/, assets/ and the engine into one self-contained page: Loose Surface.html"""
import base64, glob, json, os
R = os.path.dirname(os.path.abspath(__file__)); A = os.path.join(R, 'assets')
MIME = {'.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2'}
def uri(p): return f"data:{MIME[os.path.splitext(p)[1]]};base64," + base64.b64encode(open(p, 'rb').read()).decode()
def text(*p): return open(os.path.join(R, *p), encoding='utf8').read()
page = text('src', 'page.html')
images = {os.path.splitext(os.path.basename(p))[0]: uri(p) for p in sorted(glob.glob(A + '/*.webp') + glob.glob(A + '/*.jpg'))}
code = '\n'.join(text('src', os.path.basename(p)) for p in sorted(glob.glob(R + '/src/*.js')))
assert '</script' not in code.lower()
for k, v in {'saira500': uri(A + '/saira500.woff2'), 'saira700': uri(A + '/saira700.woff2'), 'three': text('assets', 'three.min.js').replace('</script', '<\\/script'), 'assets': json.dumps(images), 'world': text('assets', 'world.json'), 'code': code}.items():
    page = page.replace(f'@@{k}@@', v)
out = os.path.join(R, 'Loose Surface.html'); open(out, 'w', encoding='utf8', newline='\n').write(page); print(out, round(os.path.getsize(out) / 1048576, 2), 'MB')
open(os.path.join(R, 'index.html'), 'w', encoding='utf8', newline='\n').write(page)
