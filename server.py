import http.server
import socketserver
import os
import urllib.parse

PORT = 8788
WEB_ROOT = os.path.dirname(os.path.abspath(__file__))
PET_ROOT = os.path.abspath(os.path.join(WEB_ROOT, "..", "..", "图像素材"))
os.chdir(WEB_ROOT)

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.js': 'application/javascript',
        '.mjs': 'application/javascript',
        '.glb': 'model/gltf-binary',
        '.json': 'application/json',
        '.webp': 'image/webp',
        '.png': 'image/png',
    }
    def translate_path(self, path):
        parsed = urllib.parse.urlsplit(path).path
        if parsed.startswith('/pet-files/'):
            rel = urllib.parse.unquote(parsed[len('/pet-files/'):]).lstrip('/')
            norm = os.path.normpath(os.path.join(PET_ROOT, rel))
            if norm.startswith(PET_ROOT):
                return norm
            return os.path.join(PET_ROOT, '__forbidden__')
        return super().translate_path(path)
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

socketserver.TCPServer.allow_reuse_address = True
with socketserver.TCPServer(("127.0.0.1", PORT), QuietHandler) as httpd:
    print(f"Roco Kingdom 3D Plaza Web Server running at http://127.0.0.1:{PORT}/ (pet-files -> {PET_ROOT})")
    httpd.serve_forever()
