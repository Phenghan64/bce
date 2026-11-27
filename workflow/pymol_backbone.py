"""Render one single-chain peptide comparison with the project's PyMOL environment."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from pymol import cmd


def backbone(obj):
    atoms = cmd.get_model(f"{obj} and name N+CA+C+O").atom
    residues = {}
    for atom in atoms:
        group = residues.setdefault((atom.chain, atom.resi), {})
        if atom.name in group:
            raise ValueError("Ambiguous backbone atom")
        group[atom.name] = atom.coord
    if len({k[0] for k in residues}) != 1:
        raise ValueError("Expected a single peptide chain")
    return [k[1] for k in residues], np.array([
        atoms[name] for atoms in residues.values() for name in ("N", "CA", "C", "O")
    ])


def render(reference, prediction, dest):
    cmd.reinitialize()
    cmd.load(str(reference), "design")
    cmd.load(str(prediction), "prediction")
    ids, target = backbone("design")
    pred_ids, moving = backbone("prediction")
    if ids != pred_ids:
        raise ValueError("Residue numbering differs")
    a, b = moving.mean(axis=0), target.mean(axis=0)
    u, _, vt = np.linalg.svd((moving-a).T @ (target-b))
    rotation = u @ np.diag([1, 1, np.linalg.det(u @ vt)]) @ vt
    xyz = cmd.get_coords("prediction")
    cmd.load_coords((xyz-a) @ rotation+b, "prediction")
    _, aligned = backbone("prediction")
    rmsd = np.sqrt(np.mean(np.sum((aligned-target)**2, axis=1)))
    cn = np.linalg.norm(aligned[-2]-aligned[0])
    dest.mkdir(parents=True, exist_ok=True)
    for obj in ("design", "prediction"):
        cmd.save(str(dest / (obj+".pdb")), obj)
    cmd.hide("everything")
    cmd.bg_color("white")
    for obj, color, radius in [("design", "0x1769a0", .13), ("prediction", "0xf28a25", .13)]:
        cmd.show("sticks", f"{obj} and name N+CA+C+O")
        cmd.color(color, obj)
        cmd.set("stick_radius", radius, obj)
    cmd.distance("terminal_CN", f"prediction and resi {ids[-1]} and name C",
                 f"prediction and resi {ids[0]} and name N")
    cmd.set("dash_color", "black")
    cmd.hide("labels", "terminal_CN")
    cmd.set("orthoscopic", 1)
    cmd.orient("design and name CA")
    cmd.zoom("design and name N+CA+C+O", 2)
    cmd.save(str(dest/"comparison.pse"))
    cmd.png(str(dest/"overlay.png"), width=1200, height=850, dpi=300, ray=1)
    report = dict(backbone_atoms=len(target), rmsd_A=float(rmsd), terminal_CN_A=float(cn),
                  pymol=cmd.get_version()[0], fit="Kabsch, corresponding N/CA/C/O, no rejection",
                  sources={obj:hashlib.sha256(path.read_bytes()).hexdigest()
                           for obj,path in [("design",reference),("prediction",prediction)]})
    (dest/"comparison.json").write_text(json.dumps(report, indent=2)+"\n")
    cmd.reinitialize()
    cmd.load(str(dest/"comparison.pse"))
    if not np.allclose(backbone("prediction")[1], aligned, atol=1e-5):
        raise ValueError("Coordinates changed on reloading session")
    print(dest, round(rmsd,3), round(cn,3))


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    for key in ("reference", "prediction", "output"):
        p.add_argument(key, type=Path)
    args = p.parse_args()
    render(args.reference, args.prediction, args.output)
