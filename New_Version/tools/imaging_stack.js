async function Ks(entries, warnings) {
  const decoded = [];
  for (const entry of [...entries].sort(Ws)) decoded.push({entry, img: await Gs(entry.data, entry.name)});
  const scans = decoded.filter(({entry}) => !Is(entry.name));
  const masks = decoded.filter(({entry}) => Is(entry.name));
  if (!scans.length) throw Error("Add at least one MRI image.");
  const {w: width, h: height, origW, origH} = scans[0].img;
  const sameSize = ({img}) => img.w === width && img.h === height && img.origW === origW && img.origH === origH;
  if (!scans.every(sameSize)) throw Error("The image stack contains mixed dimensions. Choose a single consistently sized stack.");
  const depth = scans.length, area = width * height;
  if (depth > 512 || area * depth > 24000000) throw Error("Image stack exceeds the viewer limit.");
  const pixels = new Uint8Array(area * depth);
  const key = (name) => name.toLowerCase().replace(/\.[^.]+$/, "").replace(/(^|[_ .-])(seg|mask|label|gt|groundtruth)(?=$|[_ .-])/g, "$1").replace(/[_ .-]+/g, "_").replace(/^_|_$/g, "");
  const matches = new Map(masks.map((item) => [key(item.entry.name), item]));
  const paired = scans.length === 1 && masks.length === 1 ? masks : scans.map(({entry}) => matches.get(key(entry.name)));
  const validReference = masks.length === scans.length && matches.size === masks.length &&
    new Set(scans.map(({entry}) => key(entry.name))).size === scans.length &&
    paired.every((item) => item && sameSize(item));
  const annotation = validReference ? new Uint8Array(pixels.length) : null;
  if (masks.length && !annotation) warnings.push("Reference masks did not match every MRI slice by filename and dimensions. The annotation was skipped.");
  for (let z = 0; z < depth; z++) {
    const image = scans[z].img.g;
    const reference = paired[z]?.img.g;
    const threshold = reference?.some((value) => value > 3) ? 128 : 1;
    // The renderer reads stored y upward and displays it top down.
    for (let y = 0; y < height; y++) {
      const dest = (height-1-y+height*z)*width;
      pixels.set(image.subarray(y*width, (y+1)*width), dest);
      if (annotation) {
        for (let x = 0; x < width; x++) annotation[dest+x] = reference[y*width+x] >= threshold ? 3 : 0;
      }
    }
  }
  if (scans.some(({img}) => img.colour)) warnings.push("Colour images were converted to grayscale.");
  if (width !== origW || height !== origH) warnings.push("Images were resized for display. Use native MRI volumes for spatial measurements.");
  const name = depth === 1 ? scans[0].entry.name.replace(/\.[^.]+$/, "") : `Image stack (${depth} slices)`;
  const modality = Fs(scans[0].entry.name) || "T1";
  return {
    dims: [width,height,depth], spacing: [1,1,1], modalities: {[modality]:pixels}, gt: annotation,
    gtStyle: "binary", name, meta: {Format: "Image upload", Dimensions: `${width} × ${height} × ${depth}`,
      "Voxel spacing": "Unavailable for image uploads", Orientation: "Image rows and columns as stored"},
  };
}
