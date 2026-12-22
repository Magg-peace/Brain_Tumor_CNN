export function niftiAffine(view, littleEndian, spacing) {
  const int = (offset) => view.getInt16(offset, littleEndian);
  const float = (offset) => view.getFloat32(offset, littleEndian);
  if (int(254) > 0) {
    const matrix = Array.from({length: 3}, (_, row) => Array.from({length: 4}, (_, col) => float(280 + row * 16 + col * 4)));
    return matrix.flat().every(Number.isFinite) ? matrix : null;
  }
  if (int(252) <= 0) return null;
  let b = float(256), c = float(260), d = float(264);
  const length = Math.hypot(b, c, d);
  if (!Number.isFinite(length)) return null;
  if (length > 1) [b, c, d] = [b / length, c / length, d / length];
  const a = Math.sqrt(Math.max(0, 1 - b*b - c*c - d*d));
  const rotation = [
    [a*a+b*b-c*c-d*d, 2*(b*c-a*d), 2*(b*d+a*c)],
    [2*(b*c+a*d), a*a+c*c-b*b-d*d, 2*(c*d-a*b)],
    [2*(b*d-a*c), 2*(c*d+a*b), a*a+d*d-b*b-c*c],
  ];
  const scale = [...spacing];
  if (float(76) < 0) scale[2] *= -1;
  const matrix = rotation.map((row, index) => [...row.map((entry, axis) => entry * scale[axis]), float(268 + 4*index)]);
  return matrix.flat().every(Number.isFinite) ? matrix : null;
}

export function alignNifti({dims, spacing, affine, vols, ...rest}) {
  if (!affine || dims[2] === 1) return {dims, spacing, affine, vols, ...rest, orientation: "Stored image axes"};
  const axes = affine.map((row) => row.slice(0, 3).reduce((best, value, index) =>
    Math.abs(value) > Math.abs(row[best]) ? index : best, 0));
  const nearCardinal = new Set(axes).size === 3 && affine.every((row, index) =>
    Math.abs(row[axes[index]]) > 0 && row.slice(0, 3).every((value, axis) => axis === axes[index] || Math.abs(value) < Math.abs(row[axes[index]]) * 0.0001));
  if (!nearCardinal) return {dims, spacing, affine, vols, ...rest, orientation: "Stored axes (oblique acquisition)"};

  const flip = axes.map((axis, index) => affine[index][axis] < 0);
  const shape = axes.map((axis) => dims[axis]);
  const steps = axes.map((axis, index) => Math.abs(affine[index][axis]));
  const strides = [1, dims[0], dims[0]*dims[1]];
  const offset = axes.reduce((sum, axis, index) => sum + (flip[index] ? (dims[axis]-1)*strides[axis] : 0), 0);
  const signed = axes.map((axis, index) => (flip[index] ? -1 : 1) * strides[axis]);
  const origin = affine.map((row) => row[3] + axes.reduce((sum, axis, index) =>
    sum + (flip[index] ? row[axis]*(dims[axis]-1) : 0), 0));
  const canonical = steps.map((step, row) => [0, 1, 2].map((column) => row === column ? step : 0).concat(origin[row]));
  const volumes = axes.every((axis, index) => axis === index) && !flip.some(Boolean) ? vols : vols.map((volume) => {
    const out = new volume.constructor(volume.length);
    let index = 0;
    for (let z = 0; z < shape[2]; z++) {
      for (let y = 0; y < shape[1]; y++) {
        let input = offset + z*signed[2] + y*signed[1];
        for (let x = 0; x < shape[0]; x++, input += signed[0]) out[index++] = volume[input];
      }
    }
    return out;
  });
  return {...rest, dims: shape, spacing: steps, affine: canonical, vols: volumes, orientation: "RAS"};
}

export function sameGrid(first, next) {
  if (first.dims.some((size, axis) => size !== next.dims[axis]) ||
      first.spacing.some((size, axis) => Math.abs(size - next.spacing[axis]) > .001)) return false;
  if (!first.affine || !next.affine) return !first.affine && !next.affine;
  return first.affine.every((row, i) => row.every((value, j) => Math.abs(value - next.affine[i][j]) < (j === 3 ? .1 : .001)));
}

export function orderDicom(images) {
  const first = images[0];
  const dot = (a, b) => a.reduce((total, v, i) => total + v*b[i], 0);
  const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const valid = (values, size) => values?.length === size && values.every(Number.isFinite);
  const reference = first.orientation;
  if (!valid(reference, 6) || !images.every((item) => valid(item.position, 3) && valid(item.orientation, 6))) {
    const ordered = [...images].sort((a, b) => a.inst - b.inst || a.name.localeCompare(b.name, undefined, {numeric: true}));
    return {images: ordered, spacing: first.thickness, affine: null, warning: "DICOM positions or directions are incomplete. Using instance order."};
  }
  const row = reference.slice(0, 3), column = reference.slice(3);
  const normal = cross(row, column);
  if (Math.abs(Math.hypot(...normal) - 1) > .01 || images.some(({orientation}) =>
    orientation.some((value, index) => Math.abs(value - reference[index]) > .001))) {
    throw new Error("The DICOM slices have inconsistent orientations. Upload a single parallel series.");
  }
  const sorted = images.map((item) => ({item, distance: dot(normal, item.position)}))
    .sort((a, b) => a.distance - b.distance || a.item.inst - b.item.inst);
  const unique = sorted.filter((entry, index) => index === 0 || entry.distance - sorted[index-1].distance > .001);
  const steps = unique.slice(1).map((item, index) => item.distance - unique[index].distance);
  const spacing = steps.length ? [...steps].sort((a, b) => a-b)[Math.floor(steps.length / 2)] : first.thickness;
  const warnings = [];
  if (unique.length !== sorted.length) warnings.push("Repeated slice positions were skipped.");
  if (steps.some((step) => Math.abs(step - spacing) > Math.max(.1, spacing * .08))) {
    warnings.push("Slice spacing is uneven. Review the acquired slices before relying on cross-plane or 3D views.");
  }
  const top = unique[0].item.position;
  const voxelSteps = [first.pixelSpacing[1], first.pixelSpacing[0], spacing];
  const affine = normal.map((_, axis) => {
    const ras = axis === 2 ? 1 : -1;
    return [row[axis]*voxelSteps[0]*ras, -column[axis]*voxelSteps[1]*ras, normal[axis]*spacing*ras,
      (top[axis]+column[axis]*voxelSteps[1]*(first.rows-1))*ras];
  });
  return {images: unique.map(({item}) => item), spacing, affine: warnings.some((warning) => warning.includes("uneven")) ? null : affine, warning: warnings.join(" ")};
}

export function referenceRanges(mask, dims) {
  if (!mask?.some(Boolean)) return null;
  const [width, height] = dims;
  const limits = [[dims[0], -1], [dims[1], -1], [dims[2], -1]];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const position = [i % width, Math.floor(i / width) % height, Math.floor(i / (width * height))];
    position.forEach((coordinate, axis) => {
      limits[axis][0] = Math.min(limits[axis][0], coordinate);
      limits[axis][1] = Math.max(limits[axis][1], coordinate);
    });
  }
  return limits.map(([min,max]) => min === max ? String(min + 1) : `${min + 1}–${max + 1}`);
}
