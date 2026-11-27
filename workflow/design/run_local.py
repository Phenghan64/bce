"""Run one persisted design job inside the existing Foundry environment."""
import gzip
import json
import os
from pathlib import Path
import sys

import gemmi
import torch

TOOLS = Path(__file__).resolve().parents[2] / ".tools/foundry-eval"
job = Path(sys.argv[1]).resolve()
req = json.loads((job / "request.json").read_text())
torch.set_num_threads(4)


def backbone():
    from hydra import compose, initialize_config_dir
    from rfd3.run_inference import run_inference
    design = dict(req["spec"])
    if "input" in design:
        design["input"] = str(job / "reference.pdb")
    (job / "input.json").write_text(json.dumps({"design": design}))
    with initialize_config_dir(config_dir=str(TOOLS / "cyclic-src/models/rfd3/configs"), version_base="1.3"):
        cfg = compose(config_name="inference", overrides=[
            f"inputs={job}/input.json", f"out_dir={job}/outputs", f"ckpt_path={TOOLS}/rfd3.ckpt",
            f"seed={req['seed']}", "diffusion_batch_size=1", "n_batches=1", "compile_model=false",
            "compile_cuda_graphs=false", "inference_kernel_backend=torch", "inference_num_workers=0",
            "inference_batch_size=1"])
    run_inference(cfg)
    cif, = (job / "outputs").rglob("*.cif.gz")
    (job / "backbone.cif").write_bytes(gzip.decompress(cif.read_bytes()))
    st = gemmi.read_structure(str(job / "backbone.cif"))
    st.write_pdb(str(job / "backbone.pdb"))
    meta = json.loads(cif.with_suffix("").with_suffix(".json").read_text())
    proteins = {}
    ligands = []
    for chain in st[0]:
        for res in chain:
            if gemmi.find_tabulated_residue(res.name).is_amino_acid():
                proteins.setdefault(chain.name, []).append(f"{chain.name}{res.seqid.num}")
            elif res.name in design.get("ligand", "").split(","):
                ligands.append(dict(chain=chain.name, number=res.seqid.num, name=res.name, atoms=len(res)))
    if not proteins:
        raise ValueError("未找到输出蛋白链")
    mapped = meta["diffused_index_map"]
    fixed = [mapped[label] for label in design.get("unindex", "").split(",") if label]
    if not set(fixed) <= {r for chain in proteins.values() for r in chain}:
        raise ValueError("输出基序编号无法核验")
    return dict(chains=proteins, ligands=ligands, fixed=fixed, seed=req["seed"])


def sequence():
    from mpnn.inference_engines.mpnn import MPNNInferenceEngine
    parent = job.parent / req["parent"]
    meta = json.loads((parent / "result.json").read_text())
    chain = req["chain"]
    allowed = [r for r in meta["chains"][chain] if r not in meta["fixed"]]
    if "designed" in req:
        selected = req["designed"]
        if not isinstance(selected, list) or not all(isinstance(r, str) and r in allowed for r in selected):
            raise ValueError("所选位置不属于可设计区域")
        allowed = list(dict.fromkeys(selected))
    if not allowed:
        raise ValueError("没有可设计的位置")
    st = gemmi.read_structure(str(parent / "backbone.pdb"))
    ligand = req.get("ligand")
    original = {}
    for c in st[0]:
        for i in reversed(range(len(c))):
            r = c[i]
            if gemmi.find_tabulated_residue(r.name).is_amino_acid():
                original[f"{c.name}{r.seqid.num}"] = r.name
            elif not ligand or (c.name,r.seqid.num,r.name)!=(ligand["chain"],ligand["number"],ligand["name"]):
                del c[i]
    st.remove_empty_chains()
    pdb = job / "mpnn-input.pdb"
    st.write_pdb(str(pdb))
    model = req["model"]
    ckpt = "lig.pt" if model == "ligand_mpnn" else "prot.pt"
    engine = MPNNInferenceEngine(model_type=model, checkpoint_path=str(TOOLS / ckpt), is_legacy_weights=True,
                                 out_directory=None, write_fasta=False, write_structures=False, device="mps")
    sequences = []
    for i in range(req["count"]):
        seed = req["seed"] + i
        with torch.inference_mode():
            result = engine.run(input_dicts=[dict(structure_path=str(pdb), seed=seed,
                                temperature=req["temperature"], designed_residues=allowed)])[0]
        arr = result.atom_array
        ca = arr[(arr.atom_name == "CA") & ~arr.atomize]
        mapped = {f"{c}{int(n)}":str(a) for c,n,a in zip(ca.chain_id,ca.res_id,ca.res_name)}
        if set(mapped)!=set(original) or any(mapped[r]!=original[r] for r in original if r not in allowed):
            raise ValueError("设计范围或固定残基校验失败")
        if ligand and not any(arr.atomize & (arr.res_name == ligand["name"])):
            raise ValueError("配体未保留在模型输入")
        seq = "".join(gemmi.find_tabulated_residue(mapped[r]).one_letter_code for r in meta["chains"][chain])
        sequences.append(dict(sequence=seq,seed=seed))
    return dict(model=model, chain=chain, designed=allowed, sequences=sequences, parent=req["parent"], ligand=ligand)


result = backbone() if req["kind"] == "rfd3" else sequence()
(job / "result.json").write_text(json.dumps(result))
