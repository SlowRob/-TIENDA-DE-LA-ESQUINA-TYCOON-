"""Genera dist/alianza-tareas.html: versión de un solo archivo para publicar en claude.ai.
Uso: python3 build-artifact.py"""
import re, pathlib
root = pathlib.Path(__file__).parent
html = (root / 'index.html').read_text()
css = (root / 'styles.css').read_text()
js = (root / 'app.js').read_text()
import base64
def data_uri(p):
    mime = {'.webp': 'image/webp', '.png': 'image/png'}[p.suffix]
    return f'data:{mime};base64,' + base64.b64encode(p.read_bytes()).decode()
# Incrusta el logo oficial y el ícono para que el archivo sea autosuficiente.
for p in sorted((root / 'brand').iterdir()):
    if p.name == 'alianza-icono-512.png': continue
    uri = data_uri(p); html = html.replace(f'brand/{p.name}', uri); js = js.replace(f"'brand/{p.name}'", f"'{uri}'")
assert '</script' not in js.lower()
body = html.split('<body>', 1)[1].rsplit('</body>', 1)[0]
body = re.sub(r'\s*<script src="https://accounts.google.com/gsi/client"[^>]*></script>', '', body)
body = body.replace('<script src="app.js"></script>', '<script>\n' + js + '\n</script>')
page = f'''<title>Alianza Tareas</title>
<meta name="claude:search" content="Gestor de tareas de la Coordinación de Proyectos de Alianza Grupo Inmobiliario. Barra lateral azul, oficina de agentes con IA trabajando en vivo, tabla de tareas (todas, mías, equipo, por proyecto), comité con constructora y comité Alianza con semáforo, proyectos, reportes, correo en solo lectura y entregables. Paleta azul y dorado.">
<meta name="theme-color" content="#1A3867">
<link rel="icon" type="image/png" href="{data_uri(root / 'brand' / 'alianza-icono.png')}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Caveat:wght@600;700&display=swap" rel="stylesheet">
<style>
:root {{ color-scheme: light; }}
{css}
</style>
{body}'''
out = root / 'dist'; out.mkdir(exist_ok=True)
(out / 'alianza-tareas.html').write_text(page)
print('dist/alianza-tareas.html', len(page), 'bytes')

# Versión instalable de un solo archivo (abre con doble clic, sin carpetas ni servidor).
standalone = f'''<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
{page.split('<style>', 1)[0]}<style>
:root {{ color-scheme: light; }}
{css}
</style>
</head>
<body>
{body}
</body>
</html>'''
(out / 'alianza-tareas-instalable.html').write_text(standalone)
print('dist/alianza-tareas-instalable.html', len(standalone), 'bytes')

# Documento completo para publicar en claude.ai (con <!DOCTYPE html>).
hosted = standalone.replace('initial-scale=1, viewport-fit=cover', 'initial-scale=1')
(out / 'index.html').write_text(hosted)
print('dist/index.html', len(hosted), 'bytes')
