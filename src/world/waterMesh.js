// Concentric Multi-Density Ocean Grid centered around Camera XZ

export function createWaterMesh(gl) {
  // Concentric warped grid: dense near camera (~1.5m spacing), smoothly expanding to 1350m horizon
  const N = 128;
  const maxRadius = 1350.0;
  const half = N / 2;

  const verts = new Float32Array((N + 1) * (N + 1) * 2);
  let vp = 0;
  for (let j = 0; j <= N; j++) {
    const ny = (j - half) / half; // [-1..1]
    const wy = Math.sign(ny) * Math.pow(Math.abs(ny), 2.35) * maxRadius;
    for (let i = 0; i <= N; i++) {
      const nx = (i - half) / half;
      const wx = Math.sign(nx) * Math.pow(Math.abs(nx), 2.35) * maxRadius;
      verts[vp++] = wx;
      verts[vp++] = wy;
    }
  }

  const indexCount = N * N * 6;
  const indices = new Uint32Array(indexCount);
  let ip = 0;
  const row = N + 1;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const a = j * row + i;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices[ip++] = a;
      indices[ip++] = c;
      indices[ip++] = b;
      indices[ip++] = b;
      indices[ip++] = c;
      indices[ip++] = d;
    }
  }

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const ebo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

  gl.bindVertexArray(null);

  return {
    draw() {
      gl.bindVertexArray(vao);
      gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_INT, 0);
      gl.bindVertexArray(null);
    },
  };
}
