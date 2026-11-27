"""Loopback-only RFD3/MPNN workbench. Supply the built preview directory as argv[1]."""
from import_structure import import_structure
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from http import HTTPStatus
from http.cookies import SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import time
from urllib.parse import urlsplit
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[2]
PUBLIC = os.environ.get("DESIGN_PUBLIC_ORIGIN", "")
BIND = os.environ.get("DESIGN_BIND", "127.0.0.1")
if PUBLIC:
    from marine_agent.access_control import verify_session, HTTPException
elif BIND != "127.0.0.1":
    raise ValueError("Preview must use loopback")
STORE = ROOT / ("results/design-accounts" if PUBLIC else "results/design-workspace")
TOOLS = ROOT / ".tools/foundry-eval"
PORT = int(os.environ.get("DESIGN_PORT", "18365"))
POOL = ThreadPoolExecutor(max_workers=1)
HEX = r"[0-9a-f]{32}"


def save(path, value):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(value))
    os.replace(tmp, path)


def read(path):
    return json.loads(path.read_text())


def check(ok, message):
    if not ok:
        raise ValueError(message)


def run(job):
    state = read(job / "state.json")
    def mark(status, **values):
        state.update(status=status, **values)
        save(job / "state.json", state)
    mark("running")
    paths = [TOOLS / part for part in ("cyclic-src/models/rfd3/src", "cyclic-src/src", "tiny-deps", "cyclic-deps",
             "extras-auto", "extras", "extras-small", "foundry-HEAD/models/mpnn/src")]
    paths.extend((ROOT / ".tools/openfold3-env/lib").glob("python*/site-packages"))
    env = dict(os.environ, PYTHONPATH=os.pathsep.join(map(str, paths)), FOUNDRY_DEVICE="mps", PYTORCH_ENABLE_MPS_FALLBACK="1")
    try:
        with (job / "run.log").open("w") as log:
            subprocess.run([TOOLS / "env/bin/python", Path(__file__).with_name("run_local.py").resolve(), job],
                           cwd=job, env=env, stdout=log, stderr=subprocess.STDOUT, check=True)
        mark("done", result=read(job / "result.json"))
    except Exception as e:
        lines=(job / "run.log").read_text(errors="replace").splitlines()
        mark("failed", error=next((s for s in reversed(lines) if s.strip()), str(e))[-500:])


class Handler(SimpleHTTPRequestHandler):
    def list_directory(self, path):
        self.send_error(403)

    def send_json(self, value, status=200, cookie=None):
        data=json.dumps(value).encode()
        self.send_response(status)
        self.send_header("Content-Type","application/json")
        self.send_header("Cache-Control","no-store")
        self.send_header("Content-Length",str(len(data)))
        if cookie:
            self.send_header("Set-Cookie",f"design_local={cookie}; Path=/design-api; HttpOnly; SameSite=Strict; Max-Age=31536000")
        self.end_headers()
        self.wfile.write(data)

    def handle_design(self):
        path=urlsplit(self.path).path
        host=urlsplit(PUBLIC).netloc if PUBLIC else f"127.0.0.1:{PORT}"
        check(self.headers.get("Host")==host,"仅限本机")
        if self.command=="POST":
            check(self.headers.get("Origin")==(PUBLIC or f"http://{host}"),"请求来源不匹配")
        match=re.fullmatch(r"/design-api/([A-Za-z0-9_-]{1,100})(?:/("+HEX+r")/backbone.cif)?",path)
        check(match,"无效的任务地址")
        if PUBLIC:
            try:
                account=verify_session(self.headers.get("Cookie",""))
            except HTTPException as exc:
                self.send_json({"error":exc.detail},exc.status_code)
                return
            token=hashlib.sha256(account.encode()).hexdigest()
            new_cookie=False
        else:
            jar=SimpleCookie(self.headers.get("Cookie",""))
            token=jar["design_local"].value if "design_local" in jar else ""
            new_cookie=not re.fullmatch("[0-9a-f]{64}",token)
            if new_cookie:
                check(self.command=="GET" and not match[2],"请先加载工作区")
                token=secrets.token_hex(32)
        session=STORE/token/match[1]
        if self.command=="GET":
            if match[2]:
                artifact=session/match[2]/"backbone.cif"
                if not artifact.is_file():
                    self.send_error(404)
                    return
                data=artifact.read_bytes()
                self.send_response(200);self.send_header("Content-Type","chemical/x-mmcif")
                self.send_header("Cache-Control","private, no-store");self.end_headers();self.wfile.write(data)
                return
            jobs=sorted((read(p) for p in session.glob("*/state.json")),key=lambda x:x["created"], reverse=True)
            self.send_json(jobs,cookie=token if new_cookie else None)
            return
        size=int(self.headers.get("Content-Length","0"))
        check(0<size<=8_000_000 and self.headers.get_content_type()=="application/json","请求格式或大小不支持")
        req=json.loads(self.rfile.read(size))
        kind=req["kind"]
        check(type(req.get("seed")) is int and 0<=req["seed"]<2**31-100,"无效随机种子")
        reference=req.pop("reference",None)
        if kind=="upload":
            name = req.get("name")
            check(isinstance(name,str) and 0<len(name)<=255,"文件名无效")
            ext = Path(name).suffix.lower()
            check(ext in (".pdb",".cif",".mmcif") and isinstance(reference,str),"请选择 PDB 或 mmCIF 结构文件")
            structure, meta = import_structure(reference,ext)
            job=session/uuid4().hex
            job.mkdir(parents=True)
            (job/("original"+ext)).write_text(reference)
            structure.make_mmcif_document().write_file(str(job/"backbone.cif"))
            structure.write_pdb(str(job/"backbone.pdb"))
            save(job/"result.json",meta)
            save(job/"request.json",req)
            state=dict(id=job.name,kind=kind,status="done",created=time.time(),request=req,result=meta)
            save(job/"state.json",state)
            self.send_json(state,201)
            return
        if kind=="rfd3":
            spec=req["spec"]
            check(isinstance(spec,dict) and set(spec)<={"input","length","cyclic_chains","ligand","unindex","select_fixed_atoms","allow_ligand_on_existing_chain"},"不支持的设计条件")
            check(re.fullmatch(r"[1-9]\d{0,2}(-[1-9]\d{0,2})?",spec["length"]),"长度格式无效")
            bounds=list(map(int,spec["length"].split("-")))
            check(bounds[0]<=bounds[-1]<=256,"本机工作区单链可提交 1–256 个残基")
            check("cyclic_chains" not in spec or spec["cyclic_chains"]==["A"],"无效环化链")
            check(type(spec.get("allow_ligand_on_existing_chain",False)) is bool,"无效的配体链参数")
            if "input" in spec:
                check(isinstance(reference,str) and any(s.startswith("ATOM  ") for s in reference.splitlines()),"缺少参考结构")
                check(all(re.fullmatch(r"[A-Za-z][0-9]+",v) for v in spec["unindex"].split(",")),"基序标识无效")
                check(all(re.fullmatch(r"[A-Za-z0-9]+",k) and re.fullmatch(r"[A-Za-z0-9,']*",v) for k,v in spec["select_fixed_atoms"].items()),"固定原子无效")
                if "ligand" in spec:
                    check(re.fullmatch(r"[A-Za-z0-9,]+",spec["ligand"]),"配体名称无效")
                spec["input"]="reference.pdb"
            else:
                check(set(spec)<={"length","cyclic_chains"},"约束设计需要输入结构")
        else:
            check(kind=="mpnn" and re.fullmatch(HEX,req["parent"]),"无效的来源骨架")
            parent=read(session/req["parent"]/"state.json")
            check(parent["kind"] in ("rfd3","upload") and parent["status"]=="done","骨架尚未完成")
            result=parent["result"]
            check(req["chain"] in result["chains"],"链不存在")
            check(req["model"] in ("protein_mpnn","ligand_mpnn"),"未知模型")
            check(type(req["count"]) is int and 1<=req["count"]<=16,"候选数应为 1–16")
            check(0<float(req["temperature"])<=1,"温度应大于 0 且不超过 1")
            if req["model"]=="ligand_mpnn":
                check(req.get("ligand") in result["ligands"],"请确认输出结构中的配体")
            else:
                req.pop("ligand",None)
        job=session/uuid4().hex
        job.mkdir(parents=True)
        if kind=="rfd3" and reference:
            (job/"reference.pdb").write_text(reference)
        save(job/"request.json",req)
        state=dict(id=job.name,kind=kind,status="queued",created=time.time(),request=req)
        save(job/"state.json",state)
        POOL.submit(run,job)
        self.send_json(state,202)

    def dispatch(self):
        try:
            self.handle_design()
        except (KeyError,ValueError,TypeError,AttributeError,OSError) as e:
            self.send_json({"error":str(e)},400)

    def do_GET(self):
        if self.path.startswith("/design-api/"):
            self.dispatch()
        else:
            if PUBLIC:
                self.send_error(404)
            else:
                super().do_GET()

    def do_HEAD(self):
        if PUBLIC:
            self.send_error(405)
        else:
            super().do_HEAD()

    def do_POST(self):
        self.dispatch()


if __name__=="__main__":
    server=ThreadingHTTPServer((BIND,PORT),partial(Handler,directory=sys.argv[1]))
    for p in STORE.glob("*/*/*/state.json"):
        state=read(p)
        if state["status"] in ("running","queued"):
            save(p,dict(state,status="failed",error="本机服务中断，可重新提交"))
    server.serve_forever()
