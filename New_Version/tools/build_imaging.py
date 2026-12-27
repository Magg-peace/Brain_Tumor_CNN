"""Integrate the supplied standalone NeuroVision HTML with the account app."""
import argparse
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "static" / "imaging"


def once(source, needle, replacement):
    if source.count(needle) != 1:
        raise ValueError(f"Expected one reference marker: {needle[:90]}")
    return source.replace(needle, replacement, 1)


def section(source, start, end, transform):
    left = source.index(start)
    right = source.index(end, left + len(start))
    return source[:left] + transform(source[left:right]) + source[right:]


def unwrap(html, tag):
    matches = re.findall(rf"<{tag}\b[^>]*>(.*?)</{tag}>", html, re.DOTALL | re.IGNORECASE)
    if len(matches) != 1:
        raise ValueError(f"Expected one bundled {tag} block.")
    return matches[0]


def build(path):
    html = path.read_text(encoding="utf-8-sig")
    source = unwrap(html, "script")
    provider = (ROOT / "tools" / "imaging_provider.js").read_text(encoding="utf-8-sig")
    source = section(source, "function gn({children:e})", "var _n,vn,yn", lambda _: provider)
    source = section(
        source, "async function rn(e=1500)", "async function ln()",
        lambda _: '''async function rn() {
          try {
            const response = await fetch("/api/imaging/health", {signal: AbortSignal.timeout(10000)});
            return response.ok ? await response.json() : null;
          } catch { return null; }
        }
        var cn = () => {};
        ''',
    )
    source = once(source, 'fetch(`./model_results.json`', 'fetch(`/static/imaging/model_results.json`')
    source = once(source, 'title:a?`FastAPI backend reachable`', 'title:a?.status===`ok`?`Local model backend reachable`')
    source = once(source, 'children:a?(0,$.jsxs)($.Fragment,{children:[(0,$.jsx)(`span`,{className:`pulse-dot`}),`Backend live`]}):`Standalone`',
                  'children:a?.status===`ok`?(0,$.jsxs)($.Fragment,{children:[(0,$.jsx)(`span`,{className:`pulse-dot`}),`Models connected`]}):`Viewer mode`')
    source = once(source, "children:[n&&(0,$.jsx)(fo,{})",
                  "children:[(0,$.jsx)(IntegratedLocation,{}),n&&(0,$.jsx)(fo,{})")
    source = once(source, '(0,$.jsx)(Ie,{})]})]}),o&&', '(0,$.jsx)(IntegratedAccountActions,{}),(0,$.jsx)(Ie,{})]})]}),o&&')
    source = section(
        source, "function Ys(){let{loadUpload", "function rc(){let{study",
        lambda part: part.replace(
            "Files are parsed locally in your browser",
            "Files are parsed in your browser",
        ).replace(
            "nothing is uploaded to a server in standalone mode.",
            "Only pixel data is sent to the local model for analysis. Use de-identified files.",
        ).replace(
            "Study loaded.`}),` Metadata parsed and the analysis pipeline has run.",
            "Study loaded.`}),` The viewer is ready. Model analysis can continue in the background.",
        ).replace("r?`Backend detected", "r?.status===`ok`?`Backend detected")
        .replace("up to 600 MB", "up to 256 MB per study"),
    )
    source = section(
        source, "function uc(){let{study", "function dc(e,t)",
        lambda part: part.replace('(0,$.jsx)(La,{})', '(0,$.jsx)(La,{}),(0,$.jsx)(IntegratedStudyControls,{})')
        .replace('()=>e?.gt?no(e.dims,e.gt,`axial`):0,[e]', '()=>t?.camSlice??(e?.gt?no(e.dims,e.gt,`axial`):0),[e,t?.camSlice]')
        .replace('sc(e,`T1gd`)', 'sc(e,t.inputModality||`T1gd`)')
        .replace('Start the FastAPI backend with your trained Keras model', 'Connect a trained Keras checkpoint in the local model backend'),
    )
    source = section(
        source, "function gc(){let{study:e,analysis:t,loadSample", "function vc(){let{role",
        lambda part: part.replace(
            'let g=Xa(e.dims,r).n,_=sc(e,l)',
            'let g=Xa(e.dims,r).n,_=sc(e,t.inputModality||l)',
        ).replace('`Original MRI — ${l}`', '`Original MRI — ${t.inputModality||l}`')
        .replace('t?.camSlice!=null&&r===`axial`?o(t.camSlice)', 't?.camSlice!=null&&r===`axial`?(o(t.camSlice),t.inputModality&&u(t.inputModality))')
        .replace('disabled:!e.modalities[t],onClick:()=>u(t)', 'disabled:(e.source===`upload`&&t!==l)||!e.modalities[t],onClick:()=>u(t)')
        .replace(
            'children:[`Peak activation lies in the `,(0,$.jsx)(`b`,{style:{color:`#fff`},children:v.loc}),`.`]',
            'children:v.loc&&[`Sample location: `,(0,$.jsx)(`b`,{style:{color:`#fff`},children:v.loc})]',
        ),
    )
    source = once(
        source, "function Zt(e,t){let n=t?.classification",
        '''function Zt(e,t){if(t.mode==="live")return {
          text:"Warmer regions indicate stronger relative contribution to the selected classifier score on the analyzed axial slice.",
          loc:null
        };let n=t?.classification''',
    )
    source = once(
        source, 'location:Jt(o.centroid,r),computedAt:',
        'location:e.source===`demo`?Jt(o.centroid,r):`Voxel-grid overlay; anatomical location unverified`,computedAt:',
    )
    source = once(
        source, 'study:{name:e.name,source:e.source,dims:e.dims,spacing:e.spacing,modalities:Object.keys(e.modalities),metadata:e.meta}',
        'study:{name:e.source===`upload`?`Uploaded MRI study`:e.name,source:e.source,dims:e.dims,spacing:e.spacing,modalities:Object.keys(e.modalities)},analyzedSlice:t.camSlice==null?null:t.camSlice+1,analyzedModality:t.inputModality||null',
    )
    source = once(source, 'var ks=629145600', 'var ks=268435456')
    source = once(source, 'e.size>629145600', 'e.size>ks')
    source = once(
        source, 'async function qs(e,t=()=>{}){let n=[],r=0;',
        '''async function qs(e,t=()=>{}){if(e.length>2048||e.reduce((size,file)=>size+file.size,0)>ks)
        throw Error("Choose up to 2,048 files totaling at most 256 MB.");
        let remaining=ks, entries=0;let n=[],r=0;''',
    )
    source = once(
        source, 'filter:e=>!e.name.endsWith(`/`)&&!/__MACOSX|\\.DS_Store/.test(e.name)',
        '''filter:e=>{
          if(e.name.endsWith("/")||/__MACOSX|\\.DS_Store/.test(e.name))return false;
          if(++entries>2048||(remaining-=e.originalSize)<0)throw Error("ZIP expands beyond the study limit.");
          return true;
        }''',
    )
    source = once(source, 'else n.push({name:i.name,path:i.name,data:o});',
                  'else{remaining-=o.length;if(remaining<0)throw Error("Study expands beyond the upload limit.");n.push({name:i.name,path:i.name,data:o})}')
    source = once(source, 'let e=bs(r);n=e.buffer.slice',
                  'if(n.byteLength<18||new DataView(n).getUint32(n.byteLength-4,true)>ks)throw Error("Compressed NIfTI exceeds the study limit.");let e=bs(r);n=e.buffer.slice')
    source = once(
        source, 'if(!(p>0&&m>0&&h>0))',
        'if(p*m*h>24000000||Math.max(p,m,h)>512)throw Error("Volume exceeds 24 million voxels or 512 per axis.");if(!(p>0&&m>0&&h>0))',
    )
    source = once(source, 'if(u+_*v>n.byteLength)', 'if(u+_*v*Math.min(g,4)>n.byteLength)')
    source = once(source, 'let c=o.w,l=o.h,u=s.length,d=c*l,f=new Uint8Array(d*u);',
                  'let c=o.w,l=o.h,u=s.length,d=c*l;if(d*u>24000000||u>512)throw Error("Image stack exceeds the viewer limit.");let f=new Uint8Array(d*u);')
    source = once(source, 'let a=r.cols,o=r.rows,s=i.length,c=new Float32Array(a*o*s);',
                  'let a=r.cols,o=r.rows,s=i.length;if(a*o*s>24000000||Math.max(a,o,s)>512)throw Error("DICOM series exceeds the viewer limit.");let c=new Float32Array(a*o*s);')
    source = once(source, 'let g=f*p,_=new Float32Array(g)', 'if(Math.max(f,p)>512)throw Error("DICOM dimensions exceed 512 pixels per side.");let g=f*p,_=new Float32Array(g)')
    source = once(source, 'let l=0,u=255;for(let e=0;e<256;e++)if(l+=s[e],l>=c*t)',
                  'if(!c)return new Uint8Array(o);let l=0,u=255;for(let e=0;e<256;e++)if(l+=s[e],l>=c*t)')
    source = source.replace('name:`Baseline U-Net`,loss:`Binary cross-entropy`',
                            'name:`Baseline U-Net`,loss:`Dice loss`')
    source = source.replace('Baseline ? Binary cross-entropy', 'Baseline ? Dice loss')
    source = source.replace('Scores every pixel independently.', 'Measures overlap with the reference mask.')
    source = source.replace('Use the FastAPI backend or decompress first (e.g. gdcmconv --raw).',
                            'Decompress the DICOM series before opening it here.')
    source = source.replace('FastAPI backend', 'Flask model backend').replace('`FastAPI`,', '`Flask`,')
    source = source.replace('/api/analyze ? /api/health', '/api/imaging/analyze ? /api/imaging/health')
    source = source.replace('`backend/models/`', '`models/`').replace('`uvicorn main:app --reload`', '`python app.py`')
    source = source.replace('Backend live?', 'Models connected?').replace('public/model_results.json', 'static/imaging/model_results.json')
    source = once(
        source, 'title:`Training curves`,icon:_r,children:u?(0,$.jsx)(Va,{xs:u.epochs,yMin:.5,yMax:1,series:[{name:`Train`,color:`#22d3ee`,data:u.trainAcc},{name:`Validation`,color:`#f472b6`,data:u.valAcc}]}):',
        '''''''''title:`Fine-tuned MobileNetV2 training curves`,icon:_r,children:u?(0,$.jsxs)($.Fragment,{children:[
          (0,$.jsx)(`h3`,{children:`Accuracy`}),
          (0,$.jsx)(Va,{xs:u.epochs,yMin:.5,yMax:1,series:[{name:`Train`,color:`#22d3ee`,data:u.trainAcc},{name:`Validation`,color:`#f472b6`,data:u.valAcc}]}),
          u.trainLoss&&u.valLoss&&(0,$.jsxs)($.Fragment,{children:[
            (0,$.jsx)(`h3`,{children:`Loss`}),
            (0,$.jsx)(Va,{xs:u.epochs,yMin:0,yMax:Math.max(...u.trainLoss,...u.valLoss)*1.1,series:[{name:`Train`,color:`#22d3ee`,data:u.trainLoss},{name:`Validation`,color:`#f472b6`,data:u.valLoss}]}),
          ]}),
        ]}):''''''''',
    )
    source = source.replace('Scale pixels by `', 'MobileNetV2 and the custom CNN scale pixels by `')
    source = source.replace(' (no mean/std standardisation).', '. EfficientNetB0 receives values in [0, 255].')
    source = source.replace(' (bilinear).', '.')

    report = (ROOT / "tools" / "imaging_report.js").read_text(encoding="utf-8-sig")
    source = section(source, "function tT({study:", "ja(),Sn(),Ya(),cc();function nT()", lambda _: report)
    source = once(source, 'for(let n of t){let t=qt(n.mask,r,e.spacing);',
                  'for(let n of t){if(n.kind===`unavailable`)continue;let t=qt(n.mask,r,e.spacing);')
    source = once(source, 'let a=t[1],o=n.geom&&n.geom.n?n.geom:qt(a.mask,r,e.spacing)',
                  'let a=t[1].kind===`unavailable`?t[0]:t[1],o=n.geom&&n.geom.n?n.geom:a.kind===`unavailable`?{volumeMl:null,centroid:[0,0,0],extentMm:[0,0,0]}:qt(a.mask,r,e.spacing)')
    source = section(source, "function La(){", "function Ra(", lambda part: part.replace(
        'e.mode===`heuristic`', 'e.mode===`viewer`').replace(
        'Uploaded study ? no trained model connected.', 'Uploaded study ? viewer mode.').replace(
        'The mask shown is a classical intensity-threshold heuristic on "', 'Scan available for review: "').replace(
        ', not a U-Net. Classification and Grad-CAM need the model backend (see README ? ?Connect your trained models?).',
        '. Classification and Grad-CAM require a trained classifier.').replace(
        '; segmentation is from your U-Net.', '; a trained U-Net mask is available.').replace(
        '; the mask shown is still the intensity heuristic (no U-Net result for this study).',
        '; trained tumour segmentation is unavailable for this study.'))
    source = section(
        source, "function rc(){let{study:e,analysis:t}", "function uc(){let{study",
        lambda part: part.replace(
            't.segmentation.models.forEach(e=>n.push({id:e.id,name:e.name,mask:e.mask,style:`binary`}))',
            't.segmentation.models.filter(e=>e.kind!==`unavailable`).forEach(e=>n.push({id:e.id,name:e.name,mask:e.mask,style:`binary`}))'
            ',!n.length&&n.push({id:`none`,name:`Original image only`,mask:t.segmentation.models[0].mask,style:`binary`})',
        ).replace('no(e.dims,k.mask,`axial`)', '(k.id===`none`?Math.floor(e.dims[2]/2):no(e.dims,k.mask,`axial`))')
        .replace('no(e.dims,k.mask,`coronal`)', '(k.id===`none`?Math.floor(e.dims[1]/2):no(e.dims,k.mask,`coronal`))')
        .replace('no(e.dims,k.mask,`sagittal`)', '(k.id===`none`?Math.floor(e.dims[0]/2):no(e.dims,k.mask,`sagittal`))'),
    )
    source = section(
        source, "function hc(){let{study", "function gc(){let{study",
        lambda part: part.replace(
            'let h=sc(e,`FLAIR`),',
            '''if(t.mode!==`simulated`&&!t.segLive)return (0,$.jsxs)(`div`,{className:`page`,children:[
              (0,$.jsx)(Wa,{title:`U-Net Segmentation`,icon:mi}),
              (0,$.jsx)(La,{}),
              (0,$.jsxs)(Ga,{title:`Trained mask unavailable`,className:`mt`,children:[
                (0,$.jsx)(`p`,{children:e.gt?`The MRI Viewer can display the annotation supplied with this study.`:`A trained U-Net checkpoint and a FLAIR input are required to generate a tumour mask.`}),
                (0,$.jsx)(yt,{to:`/viewer`,className:`btn`,children:`Open MRI Viewer`})
              ]})
            ]});let h=sc(e,`FLAIR`),''',
        ).replace('l.find(e=>e.id===r)||l[1]', 'l.find(e=>e.id===r&&e.kind!==`unavailable`)||l.find(e=>e.kind!==`unavailable`)')
        .replace('children:l.map(e=>', 'children:l.filter(e=>e.kind!==`unavailable`).map(e=>')
        .replace('g.volumeMl.toFixed(1)', 'Ja(g.volumeMl,1)').replace('_.volumeMl.toFixed(1)', 'Ja(_.volumeMl,1)'),
    )
    source = section(
        source, "function gc(){let{study", "function vc(){let{role",
        lambda part: part.replace(
            'let n=0,r=0;for(let i=0;i<t.cam.length;i++){let a=t.cam[i]>128?t.cam[i]:0;r+=a,e.gt[i]>0&&(n+=a)}return r?n/r:null',
            'return activationReference(t.cam,e.gt)',
        ).replace('of strong activation falls inside the ground-truth tumour ',
                  'of high-activation intensity overlaps the supplied reference mask ')
        .replace('. High values suggest the model attends to the lesion rather than background.',
                 '. Grad-CAM shows model focus. A separate segmentation mask is required to trace a boundary.')
        .replace('caption:`Heatmap overlay`})', 'caption:`Heatmap overlay`}),e.gt&&(0,$.jsx)(Xs,{...b,image:_,mask:e.gt,maskStyle:e.gtStyle,mode:`overlay`,caption:`Supplied reference mask`})'),
    )
    source = section(
        source, "function nT(){let{study", "var rT=",
        lambda part: part.replace(
            'let n=t.segmentation.models.find(e=>e.id===u);dc(fc(n.mask,e.dims,e.spacing),`${n.id}_mask.nii.gz`)',
            'let n=t.segmentation.models.find(e=>e.id===u&&e.kind!==`unavailable`),mask=n?.mask||e.gt;if(!mask)return;dc(fc(mask,e.dims,e.spacing),`${n?.id||"reference"}_mask.nii.gz`)',
        ).replace('className:`btn`,onClick:()=>{let n=t.segmentation.models.find', 'className:`btn`,disabled:!e.gt&&!t.segmentation.models.some(m=>m.kind!==`unavailable`),onClick:()=>{let n=t.segmentation.models.find')
        .replace('children:[(0,$.jsx)(Vr,{size:14}),`Segmentation mask (.nii.gz)`]',
                 'children:[(0,$.jsx)(Vr,{size:14}),t.segLive||t.mode===`simulated`?`Segmentation mask (.nii.gz)`:`Reference mask (.nii.gz)`]'),
    )
    source = once(source, '`}}),y&&(0,Qs.jsxs)(Qs.Fragment', '`}}),y&&e.source===`demo`&&(0,Qs.jsxs)(Qs.Fragment')
    source = source.replace('a classical intensity heuristic is used for segmentation; classification and Grad-CAM stay unavailable.',
                            'the original scan and supplied reference mask remain available in the MRI Viewer.')

    source = section(source, "function za(){", "function Ba(", lambda _: "function za(){return (0,Ua.jsx)(IntegratedStudySelector,{})}")
    source = section(source, "function Ra(){", "function za(){", lambda _: "function Ra(){return (0,Ua.jsx)(IntegratedEmptyStudy,{})}")
    source = once(source, 'path:`reports`,element:(0,$.jsx)(nT,{})',
                  'path:`reports`,element:(0,$.jsx)(IntegratedReports,{})')
    source = once(source, 'path:`education`,element:(0,$.jsx)(fT,{})',
                  'path:`education`,element:(0,$.jsx)(IntegratedLearning,{})')
    source = once(source, 'path:`about`,element:(0,$.jsx)(gT,{})',
                  'path:`about`,element:(0,$.jsx)(IntegratedLearning,{})')
    source = section(source, "var Na=[", "var Pa=", lambda part: re.sub(r",\{id:`about`[^}]+\}", "", part)
        .replace("Home / Dashboard", "Study overview").replace("Upload MRI Scan", "Upload MRI")
        .replace("Tumour Classification", "Classification").replace("U-Net Segmentation", "Segmentation")
        .replace("3D MRI Visualization", "3D view").replace("Grad-CAM Explainability", "Grad-CAM")
        .replace("Analysis Results", "Model results").replace("Download Reports", "Reports")
        .replace("Educational Resources", "Learning resources"))
    # Legacy links point to the role-specific learning page.
    source = source.replace('`/about`', '`/education`').replace('Heuristic demo', 'Viewer mode')
    source = section(source, "function mo(){let{role", "function ho({role", lambda part: part.replace(
        ']}),(0,$.jsx)(IntegratedAccountActions,{}),(0,$.jsx)(Ie,{})',
        ',(0,$.jsx)(IntegratedAccountActions,{})]}),(0,$.jsx)(Ie,{})',
    ))
    source = section(source, "function rc(){let{study:e,analysis:t}", "function uc(){let{study", lambda part: part.replace(
        '`Predicted tumour region (`,k.name,`)`', 'k.id===`gt`?`Supplied reference mask`:k.id===`none`?`Original image only`:`Model mask`')
        .replace('children:`Neurological display convention`', 'children:e.source===`demo`?`Synthetic orientation`:`Image grid orientation`')
        .replace('e.modalities[n]||r(Object.keys(e.modalities)[0])', 'e.modalities[n]||r(Object.keys(e.modalities)[0]),e.modalities[i]||a(Object.keys(e.modalities)[0])')
    )

    stack = (ROOT / "tools" / "imaging_stack.js").read_text(encoding="utf-8-sig")
    source = section(source, "async function Ks(e,t){", "async function qs(e,t", lambda _: stack)
    source = once(source, "for(let e=0;e<Math.min(g,4);e++)b.push(y(e));return{dims:[p,m,h]",
                  "for(let e=0;e<Math.min(g,4);e++)b.push(y(e));return{affine:niftiAffine(i,a,[Math.abs(l[1])||1,Math.abs(l[2])||1,Math.abs(l[3])||1]),dims:[p,m,h]")
    source = once(source, "let e=0;for(let n of i){let r=Rs(n.data,n.name);",
                  "let e=0,grid=null;i.sort((a,b)=>Number(Is(a.name))-Number(Is(b.name)));for(let n of i){let r=alignNifti(Rs(n.data,n.name));")
    source = once(source, "s&&(r.dims[0]!==s[0]||r.dims[1]!==s[1]||r.dims[2]!==s[2])",
                  "grid&&!sameGrid(grid,r)")
    source = once(source, "differs from first volume", "is not aligned with the primary volume")
    source = once(source, "else if(s||(s=r.dims,c=r.spacing,l=r.meta,u=n.name",
                  "else if(s||(grid=r,s=r.dims,c=r.spacing,l={...r.meta,Orientation:r.orientation},u=n.name")
    source = re.sub(r"l.Orientation=`Assumed RAS/LAS[^\x60]+`", 'l.Dimensions=s.join(" ? "),l["Voxel spacing"]=c.map(v=>v.toFixed(2)).join(" ? ")+" mm"', source, count=1)
    source = once(source, 'inst:parseInt(c[`00200013`])||0,z:x.length===3?x[2]:null,',
                  'inst:parseInt(c[`00200013`])||0,position:x,orientation:(c[`00200037`]||"").split(String.fromCharCode(92)).map(parseFloat),')
    source = once(source, 'let n=Object.values(t).sort((e,t)=>t.length-e.length)[0],r=n[0],i=n.filter(e=>e.rows===r.rows&&e.cols===r.cols);i.sort((e,t)=>e.z!=null&&t.z!=null?e.z-t.z:e.inst-t.inst);',
                  'let n=Object.values(t).sort((e,t)=>t.length-e.length)[0],r=n[0],order=orderDicom(n.filter(e=>e.rows===r.rows&&e.cols===r.cols)),i=order.images;')
    source = once(source, "let l=i.length>1&&i[0].z!=null&&Math.abs(i[1].z-i[0].z)||r.thickness;return{dims:",
                  "let l=order.spacing;return{affine:order.affine,warning:order.warning,dims:")
    source = once(source, "let n=Us(e);s=n.dims,c=n.spacing,l=n.meta", "let n=alignNifti(Us(e));if(n.warning)p.push(n.warning);s=n.dims,c=n.spacing,l={...n.meta,Orientation:n.orientation}")
    source = source.replace('l.Orientation=`Axial stack, sorted by slice position`',
                            'l.Dimensions=s.join(" ? "),l["Voxel spacing"]=c.map(v=>v.toFixed(2)).join(" ? ")+" mm"')

    source = section(source, "function rc(){let{study:e,analysis:t}", "function uc(){let{study", lambda part: part.replace(
        '[e?.id,t]),(0,ic.useEffect)', '[e?.id,!!k]),(0,ic.useEffect)')
        .replace('`Tumour overlay`','k.id===`gt`?`Reference overlay`:`Mask overlay`')
        .replace('[`mask`,`Mask only`]].map',
                 '[`mask`,`Mask only`]].filter(([name])=>k.id!==`none`||name===`original`).map')
        .replace('className:f===e?`on`:``', 'className:(k.id===`none`?`original`:f)===e?`on`:``')
        .replace('mode:t.mode||f,...t', 'mode:k.id===`none`?`original`:t.mode||f,...t')
        .replace('name:`Ground truth`', 'name:`Supplied reference mask`')
        .replace('Original vs tumour', 'Original vs mask')
        .replace('onClick:()=>d(e),children:t', 'disabled:e===`modality`?I.length<2:k.id===`none`,onClick:()=>d(e),children:t')
        .replace('(0,ac.jsx)(La,{}),(0,ac.jsxs)(`div`,{className:`grid g-viewer mt`',
                 '(0,ac.jsx)(IntegratedViewerTools,{plane:M,index:g[M],modality:e.modalities[n]?n:I[0],mask:k.id===`none`?null:k.mask,maskSource:k.name}),(0,ac.jsxs)(`div`,{className:`grid g-viewer mt`')
    )
    source = section(source, "function uc(){let{study", "function dc(", lambda part: part.replace(
        '(0,$.jsx)(IntegratedStudyControls,{})', '(0,$.jsx)(IntegratedStudyControls,{}),(0,$.jsx)(IntegratedRoleNote,{topic:`classification`})'))
    source = section(source, "function gc(){let{study", "function vc(){let{role", lambda part: part.replace(
        '(0,$.jsx)(La,{})', '(0,$.jsx)(IntegratedStudyControls,{}),(0,$.jsx)(La,{})')
        .replace('e.is2D?[`axial`]:io', 'e.is2D||t.mode===`live`?[`axial`]:io')
        .replace('type:`range`,min:0,max:g-1,value:a,onChange:e=>o(+e.target.value)',
                 'type:`range`,min:0,max:g-1,value:a,disabled:t.mode===`live`||g===1,onChange:e=>o(+e.target.value)')
        .replace('onSlice:e=>o(t=>Math.max(0,Math.min(g-1,t+e)))',
                 'onSlice:t.mode===`live`?void 0:e=>o(t=>Math.max(0,Math.min(g-1,t+e)))')
        .replace('title:`What the network is looking at`,icon:di,children:[',
                 'title:`How to read the heatmap`,icon:di,children:[(0,$.jsx)(IntegratedRoleNote,{topic:`gradcam`}),')
    )
    source = section(source, "function bT(){let{study:", "var xT,ST,CT", lambda part: part.replace(
        't.segmentation.models.forEach(e=>n.push({id:e.id,name:e.name,mask:e.mask})),n',
        't.segmentation.models.filter(e=>e.kind!==`unavailable`).forEach(e=>n.push({id:e.id,name:e.name,mask:e.mask})),'
        '!n.length&&n.push({id:`none`,name:`No mask available`,mask:t.segmentation.models[0].mask}),n'
    ).replace('crop:(e,i,a)=>((e-t/2)', 'crop:(e,i,a)=>!isPhantom||((e-t/2)')
     .replace('let[t,n,r]=e.dims,i=Math.max', 'let isPhantom=e.source===`demo`,[t,n,r]=e.dims,i=Math.max')
     .replace('M=t=>(C.id===`gt`','M=t=>C.id===`none`?[]:(C.id===`gt`')
     .replace('j(e=>e>0,m,.95,`Tumour`)', 'j(e=>e>0,m,.95,C.id===`gt`?`Reference annotation`:`Model mask`)')
     .replace('t.volumeMl.toFixed(1)', 't.volumeMl==null?`Unavailable`:t.volumeMl.toFixed(1)')
     .replace('Ground truth (sub-regions)', 'Supplied reference mask')
     .replace('children:`Tumour source`','children:`Mask source`')
     .replace('className:a===e?`on`:``,onClick:()=>o(e)', 'className:a===e?`on`:``,disabled:C.id===`none`&&e===`tumour`,onClick:()=>o(e)')
     .replace('a===`tumour`?M(`scene`)', 'a===`tumour`&&C.id!==`none`?M(`scene`)'))

    source = section(source, "function nT(){let{study", "var _T=s(", lambda _: "ja(),Sn(),Rt(),co(),tc(),Ya();")
    source = once(source, 'y&&e.source===`demo`&&(0,Qs.jsxs)(Qs.Fragment',
                  'y&&(e.source===`demo`||e.meta?.Orientation===`RAS`)&&(0,Qs.jsxs)(Qs.Fragment')
    source = source.replace('children:e.source===`demo`?`Synthetic orientation`:`Image grid orientation`',
                            'children:e.source===`demo`?`Synthetic orientation`:e.meta?.Orientation===`RAS`?`RAS display`:`Stored image axes`')
    source = section(source, "function go(){let{role", "function Ys(){let{loadUpload", lambda part: part.replace(
        '(0,$.jsx)(uo,{})', 't?(0,$.jsx)(uo,{}):(0,$.jsx)(IntegratedEmptyStudy,{})', 1))
    source = source.replace('t.volumeMl==null?`Unavailable`:t.volumeMl.toFixed(1),` mL`',
                            't.volumeMl==null?`Unavailable`:`${t.volumeMl.toFixed(1)} mL`')

    source = once(source, 'let s=null,c=[1,1,1],l={},u=``,d=!1,f={},p=[],m=null,h=`binary`;',
                  'let s=null,c=[1,1,1],l={},u=``,d=!1,f={},p=[],m=null,h=`binary`,spatialAffine=null;')
    source = once(source, 'grid=r,s=r.dims,c=r.spacing,l={...r.meta,Orientation:r.orientation}',
                  'grid=r,spatialAffine=r.affine,s=r.dims,c=r.spacing,l={...r.meta,Orientation:r.orientation}')
    source = once(source, 'if(n.warning)p.push(n.warning);s=n.dims,c=n.spacing',
                  'if(n.warning)p.push(n.warning);spatialAffine=n.affine;s=n.dims,c=n.spacing')
    source = once(source, 'source:`upload`,tumorClass:null,dims:s,spacing:c,modalities:f,gt:m',
                  'source:`upload`,tumorClass:null,dims:s,spacing:c,affine:spatialAffine,modalities:f,gt:m')
    source = once(source, 'function fc(e,t,n=[1,1,1],r=!0){',
                  'function fc(e,t,n=[1,1,1],r=!0,affine=null){')
    source = once(source, 'a.setInt16(254,1,!0),a.setFloat32(280,n[0],!0),a.setFloat32(300,n[1],!0),a.setFloat32(320,n[2],!0),',
                  'affine&&(a.setInt16(254,1,!0),affine.forEach((row,i)=>row.forEach((value,j)=>a.setFloat32(280+16*i+4*j,value,!0)))),')
    source = source.replace('NEUROVISION AI predicted mask', 'NEUROVISION AI exported mask ')
    source = once(source, 'F=(e,t)=>P(e,g[e]+t),I=',
                  'F=(p,delta)=>_(current=>({...current,[p]:Math.max(0,Math.min(Xa(e.dims,p).n-1,current[p]+delta))})),I=')

    source = section(
        source, "function uc(){let{study", "function dc(",
        lambda part: re.sub(
            r'\(0,\$\.jsxs\)\(`p`,\{children:\[`Lesion located in the `.*?t\.volumeMl\.toFixed\(1\).*?\]\}\)',
            '(0,$.jsx)(`p`,{children:t.volumeMl==null?`A segmented volume is unavailable for this study.`:`Mask volume: ${t.volumeMl.toFixed(1)} mL.`})',
            part, count=1,
        ).replace('image:e.modalities.T1gd||Object.values(e.modalities)[0]', 'image:e.modalities[t.inputModality||`T1gd`]||Object.values(e.modalities)[0]')
        .replace('`AXIAL ? T1gd`','`AXIAL ? ${t.inputModality||"T1gd"}`'),
    )
    source = section(source, "function hc(){let{study", "function gc(){let{study", lambda part: part
        .replace('e.volumeMl.toFixed(1)', 'Ja(e.volumeMl,1)').replace('u.volumeMl.toFixed(1)', 'Ja(u.volumeMl,1)'))
    source = section(
        source, "function rc(){let{study:e,analysis:t}", "function uc(){let{study",
        lambda part: part.replace(
            'let A=e.dims[2]===1,j=A&&o===`tri`?`single`:o,M=A?`axial`:c,N=A?[`axial`]:io,',
            '''let A=e.dims[2]===1,M=A?`axial`:c,N=A?[`axial`]:io,
              primary=e.modalities[n]?n:Object.keys(e.modalities)[0],
              alternatives=Object.keys(e.modalities).filter(name=>name!==primary),
              secondary=alternatives.includes(i)?i:alternatives[0],
              canCompareCam=!!t.cam&&t.mode===`live`&&M===`axial`,
              compareModes=[
                ...(k.id!==`none`?[[`mask`,`Original vs mask`]]:[]),
                ...(canCompareCam?[[`cam`,`Original vs Grad-CAM`]]:[]),
                ...(secondary?[[`modality`,`Compare modalities`]]:[]),
              ],
              comparison=compareModes.some(([name])=>name===u)?u:compareModes[0]?.[0],
              j=(A&&o===`tri`||o===`compare`&&!comparison)?`single`:o,''',
        ).replace('L=sc(e,n),R=sc(e,i)', 'L=sc(e,primary),R=secondary?sc(e,secondary):null')
        .replace('filter(([e])=>!(A&&e===`tri`))', 'filter(([e])=>!(A&&e===`tri`)&&!(e===`compare`&&!comparison))')
        .replace('[[`mask`,`Original vs mask`],[`modality`,`Modality vs modality`]].map',
                 'compareModes.map')
        .replace('className:u===e?`on`:``,disabled:e===`modality`?I.length<2:k.id===`none`',
                 'className:comparison===e?`on`:``')
        .replace('u===`modality`&&(0,ac.jsx)(`select`,{value:i,onChange:e=>a(e.target.value),children:I.map',
                 'comparison===`modality`&&(0,ac.jsx)(`select`,{"aria-label":`Second modality`,value:secondary,onChange:e=>a(e.target.value),children:alternatives.map')
        .replace('children:u===`mask`?', 'children:comparison===`mask`?')
        .replace('V(M,{key:`a`,caption:n}),V(M,{key:`b`,image:R,caption:i})',
                 '''...(comparison===`cam`?[
                   V(M,{key:`a`,index:t.camSlice,image:sc(e,t.inputModality||primary),mode:`original`,caption:`Model input ? ${t.inputModality||primary}`}),
                   V(M,{key:`b`,index:t.camSlice,image:sc(e,t.inputModality||primary),mode:`original`,cam:t.cam,caption:`Grad-CAM ? slice ${t.camSlice+1}`}),
                 ]:[
                   V(M,{key:`a`,caption:primary}),V(M,{key:`b`,image:R,caption:secondary}),
                 ])''')
        .replace('children:oc.map(e=>(0,ac.jsx)(`button`,{className:n===e?`on`:``,disabled:!I.includes(e),style:I.includes(e)?void 0:{opacity:.35,cursor:`not-allowed`},onClick:()=>r(e),children:e},e))',
                 'children:I.map(e=>(0,ac.jsx)(`button`,{className:primary===e?`on`:``,onClick:()=>r(e),children:e},e))')
        .replace('right:(0,ac.jsxs)(`button`,{className:`btn btn-sm`,onClick:B,children:[(0,ac.jsx)(Rr,{size:13}),`Tumour`]})',
                 'right:!A&&k.id!==`none`&&(0,ac.jsxs)(`button`,{className:`btn btn-sm`,onClick:B,children:[(0,ac.jsx)(Rr,{size:13}),`Find mask`]})')
        .replace('children:[(0,ac.jsx)(`div`,{className:`grid`,style:{gap:12},children:N.map',
                 'children:[A?(0,ac.jsx)(`p`,{children:`Single image ? slice 1 of 1. Upload a volume or an image stack to navigate slices.`}):(0,ac.jsx)(`div`,{className:`grid`,style:{gap:12},children:N.map')
        .replace('onClick:()=>F(t,-1),"aria-label"', 'disabled:g[t]===0,onClick:()=>F(t,-1),"aria-label"')
        .replace('onClick:()=>F(t,1),"aria-label"', 'disabled:g[t]>=Xa(e.dims,t).n-1,onClick:()=>F(t,1),"aria-label"'),
    )
    source = section(source, "function gc(){let{study", "function vc(){let{role", lambda part: part.replace(
        'children:[(0,$.jsx)(`label`,{className:`fld`,children:`Plane`})',
        'children:[t.mode===`live`?(0,$.jsx)(`p`,{className:`cam-source`,children:`${t.inputModality||"MRI"} ? axial slice ${(t.camSlice??0)+1} of ${e.dims[2]}`}):(0,$.jsxs)($.Fragment,{children:[(0,$.jsx)(`label`,{className:`fld`,children:`Plane`})')
        .replace('children:oc.map(t=>(0,$.jsx)(`button`,{className:l===t?`on`:``,disabled:(e.source===`upload`&&t!==l)||!e.modalities[t],onClick:()=>u(t),children:t},t))}),(0,$.jsxs)',
                 'children:Object.keys(e.modalities).map(t=>(0,$.jsx)(`button`,{className:l===t?`on`:``,onClick:()=>u(t),children:t},t))})]}),(0,$.jsxs)')
        .replace('children:[(0,$.jsxs)(`div`,{className:`slider-row`,style:{gridTemplateColumns:`78px 1fr 56px`},children:[(0,$.jsx)(`span`,{children:`Slice`})',
                 'children:[t.mode!==`live`&&g>1&&(0,$.jsxs)(`div`,{className:`slider-row`,style:{gridTemplateColumns:`78px 1fr 56px`},children:[(0,$.jsx)(`span`,{children:`Slice`})')
        .replace('type:`range`,min:.1,max:1,step:.05,value:s', 'type:`range`,"aria-label":`Heatmap opacity`,min:0,max:1,step:.05,value:s')
        .replace('type:`range`,min:0,max:.9,step:.05,value:d', 'type:`range`,"aria-label":`Activation threshold`,min:0,max:1,step:.05,value:d')
    )
    source = section(source, "function mo(){let{role", "function ho({role", lambda part: once(
        part, '(0,$.jsx)(Ie,{})', '(0,$.jsx)(IntegratedMRIOutlet,{route:l.pathname})'))
    source = once(source, '`Mask volume: ${t.volumeMl.toFixed(1)} mL.`}),`.`]}),',
                  '`Mask volume: ${t.volumeMl.toFixed(1)} mL.`}),')
    source = section(source, "function uc(){let{study", "function dc(", lambda part: re.sub(
        r'caption:`AXIAL[^`]*T1gd`', 'caption:`AXIAL ? ${t.inputModality||"T1gd"}`', part, count=1))

    views = (ROOT / "tools" / "imaging_analysis_views.js").read_text(encoding="utf-8-sig")
    source = once(source, "var _n,vn,yn", "\n" + views + "\nvar _n,vn,yn")
    source = section(source, "function La(){", "function Ra(", lambda _: "function La(){return $.jsx(ImagingOutputNotice,{})}")
    source = re.sub(r'Single 2-D image: axial view only[^\x60]+',
                    'Single 2D image with one axial view. Mask area is displayed in pixels.', source)
    source = once(source, 'path:`segmentation`,element:(0,$.jsx)(hc,{})',
                  'path:`segmentation`,element:(0,$.jsx)(IntegratedSegmentationPage,{})')
    source = once(source, 'path:`gradcam`,element:(0,$.jsx)(gc,{})',
                  'path:`gradcam`,element:(0,$.jsx)(IntegratedGradCAMPage,{})')
    source = section(source, "function rc(){let{study", "function uc(){let{study", lambda part: part
        .replace('t.mode===`live`&&M===`axial`', 't.mode===`live`&&M===(t.camPlane||`axial`)')
    )
    source = section(source, "function uc(){let{study", "function dc(", lambda part: part
        .replace('study:e,plane:`axial`,index:s', 'study:e,plane:t.camPlane||`axial`,index:s')
        .replace('caption:`AXIAL ? ${t.inputModality||"T1gd"}`', 'caption:`${(t.camPlane||"axial").toUpperCase()} ? ${t.inputModality||"T1gd"}`'))
    source = source.replace('analyzedSlice:t.camSlice==null?null:t.camSlice+1,analyzedModality',
                            'analyzedSlice:t.camSlice==null?null:t.camSlice+1,analyzedPlane:t.camPlane||null,analyzedModality')
    OUTPUT.mkdir(parents=True, exist_ok=True)
    imports = 'import {workspaceRequest, preferredModality, centerSlice, uploadInference, activationReference, computeInterModelAgreement, describePlane, displaySlice} from "./bridge.js";\nimport {getRoleGuide} from "../role-guides.js";\nimport {niftiAffine, alignNifti, sameGrid, orderDicom, referenceRanges} from "./geometry.js";\n'
    (OUTPUT / "reference.js").write_text("// Integrated from the supplied NeuroVision HTML.\n" + imports + source, encoding="utf-8")
    (OUTPUT / "reference.css").write_text(unwrap(html, "style"), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference_html", type=Path)
    build(parser.parse_args().reference_html)
