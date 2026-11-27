from pathlib import Path
import os,subprocess,shutil,sys
release=Path(sys.argv[1]);site=Path('/var/www/bce.dohoo.chat/current/marine-agent')
conf=Path('/etc/nginx/sites-enabled/bce.dohoo.chat').resolve()
def atomic(dest,data):
 tmp=dest.with_name(dest.name+'.design-next');tmp.write_bytes(data);tmp.chmod(dest.stat().st_mode & 0o777 if dest.exists() else 0o644);os.replace(tmp,dest)
prev=conf.read_bytes();idx=(site/'index.html').read_bytes();(release/'nginx.before').write_bytes(prev);(release/'index.before').write_bytes(idx)
marker='    location = /marine-agent/auth-api {'
route="""    location ^~ /marine-agent/design-api/ {
        auth_request /marine-agent/__auth;
        proxy_pass http://100.64.0.22:18169/design-api/;
        proxy_set_header Host $host;
        proxy_set_header Cookie $http_cookie;
        proxy_set_header Origin $http_origin;
        client_max_body_size 8m;
        proxy_connect_timeout 5s;
        proxy_read_timeout 45s;
        proxy_cache off;
    }

"""
text=prev.decode()
assert text.count(marker)==1 and 'location ^~ /marine-agent/design-api/' not in text
try:
 for folder in ('assets','rfd3-examples'):
  (site/folder).mkdir(exist_ok=True)
  for f in (release/folder).iterdir():atomic(site/folder/f.name,f.read_bytes())
 atomic(conf,text.replace(marker,route+marker).encode())
 subprocess.run(['nginx','-t'],check=True);subprocess.run(['systemctl','reload','nginx'],check=True)
 atomic(site/'index.html',(release/'index.html').read_bytes())
except BaseException:
 atomic(conf,prev);atomic(site/'index.html',idx);subprocess.run(['systemctl','reload','nginx']);raise
