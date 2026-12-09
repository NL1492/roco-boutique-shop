/** Reference model.rs: padded UV2 must contain data to replace UV1. */
export function alternateUvAttribute(geometry) {
  const uv2 = geometry.getAttribute('uv2');
  if (uv2) {
    for (let i = 0; i < uv2.count; i++) {
      if (uv2.getX(i) !== 0 || uv2.getY(i) !== 0) return 'uv2';
    }
  }
  return geometry.getAttribute('uv1') ? 'uv1' : 'uv';
}
