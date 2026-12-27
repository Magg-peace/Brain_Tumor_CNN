---
title: NeuroVision AI
emoji: 🧠
colorFrom: teal
colorTo: blue
sdk: docker
app_port: 7860
pinned: false
---

# NeuroVision AI

Brain MRI classification, Grad-CAM explainability, and U-Net segmentation research prototype.

## Required Space Secrets
Set these under **Settings → Variables and secrets**:
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `NEUROVISION_SECURE_COOKIE` = `1`
- `NEUROVISION_URL` = `https://<your-username>-<your-space>.hf.space`

Open the Space using its direct `.hf.space` URL (not the embedded iframe) so session cookies and the workspace work properly.

*Academic research and education prototype only. Not for clinical diagnosis.*
