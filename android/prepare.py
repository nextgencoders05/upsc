from pathlib import Path
import shutil,sys
dist=Path(sys.argv[1] if len(sys.argv)>1 else '../dist')
assert (dist/'index.html').exists()
root=Path('assets')
if root.exists(): shutil.rmtree(root)
shutil.copytree(dist,root)
shutil.copy('native.js',root)
p=root/'index.html'
p.write_text('\n'.join(l for l in p.read_text().splitlines() if 'fonts.google' not in l and 'fonts.gstatic' not in l).replace('<head>','<head>\n'+Path('native-head.html').read_text()))
