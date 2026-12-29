// WebGL2 Context & Resource Helpers

export function initWebGL2(canvas) {
  const gl = canvas.getContext('webgl2', {
    antialias: false, // We render to HDR FBO + tone map, or MSAA renderbuffer
    alpha: false,
    depth: true,
    stencil: false,
    powerPreference: 'high-performance',
  });
  if (!gl) {
    throw new Error('WebGL2 не поддерживается вашим браузером');
  }

  const extFloat = gl.getExtension('EXT_color_buffer_float');
  const extLinearFloat = gl.getExtension('OES_texture_float_linear');
  const extAniso =
    gl.getExtension('EXT_texture_filter_anisotropic') ||
    gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic') ||
    gl.getExtension('MOZ_EXT_texture_filter_anisotropic');

  const maxAniso = extAniso ? gl.getParameter(extAniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 1;

  return {
    gl,
    caps: {
      hasColorBufferFloat: !!extFloat,
      hasFloatLinear: !!extLinearFloat,
      extAniso,
      maxAniso,
    },
  };
}

function formatShaderError(source, log, label) {
  const lines = source.split('\n');
  const numbered = lines.map((l, idx) => `${String(idx + 1).padStart(3, ' ')}: ${l}`).join('\n');
  return `[Shader Compile Error: ${label}]\n${log}\n--- Source ---\n${numbered}`;
}

export function compileShader(gl, type, source, label = 'shader') {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(formatShaderError(source, log, label));
  }
  return shader;
}

export function createProgram(gl, vsSource, fsSource, label = 'program', transformFeedbackVaryings = null) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource, `${label}.vs`);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource, `${label}.fs`);
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);

  if (transformFeedbackVaryings && transformFeedbackVaryings.length > 0) {
    gl.transformFeedbackVaryings(program, transformFeedbackVaryings, gl.SEPARATE_ATTRIBS);
  }

  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`[Program Link Error: ${label}]\n${log}`);
  }

  // Cache uniform locations
  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    if (info) {
      const name = info.name.replace(/\[0\]$/, '');
      uniforms[name] = gl.getUniformLocation(program, info.name);
      // Also store individual array element locations if array
      if (info.size > 1) {
        for (let j = 0; j < info.size; j++) {
          const elemName = `${name}[${j}]`;
          uniforms[elemName] = gl.getUniformLocation(program, elemName);
        }
      }
    }
  }

  return { program, uniforms };
}

export function createTexture2D(gl, width, height, {
  internalFormat = gl.RGBA8,
  format = gl.RGBA,
  type = gl.UNSIGNED_BYTE,
  data = null,
  minFilter = gl.LINEAR,
  magFilter = gl.LINEAR,
  wrap = gl.CLAMP_TO_EDGE,
  mipmaps = false,
  anisotropy = 1,
  extAniso = null,
} = {}) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, width, height, 0, format, type, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minFilter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, magFilter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  if (mipmaps) {
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  if (extAniso && anisotropy > 1) {
    gl.texParameterf(gl.TEXTURE_2D, extAniso.TEXTURE_MAX_ANISOTROPY_EXT, anisotropy);
  }
  gl.bindTexture(gl.TEXTURE_2D, null);
  return tex;
}

export function createFramebuffer(gl, width, height, {
  hdr = false,
  hasColorBufferFloat = false,
  depthTexture = false,
} = {}) {
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);

  const internalFormat = hdr && hasColorBufferFloat ? gl.RGBA16F : gl.RGBA8;
  const type = hdr && hasColorBufferFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;

  const colorTex = createTexture2D(gl, width, height, {
    internalFormat,
    format: gl.RGBA,
    type,
    minFilter: gl.NEAREST,
    magFilter: gl.NEAREST,
    wrap: gl.CLAMP_TO_EDGE,
  });
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colorTex, 0);

  let depthObj = null;
  if (depthTexture) {
    depthObj = createTexture2D(gl, width, height, {
      internalFormat: gl.DEPTH_COMPONENT24,
      format: gl.DEPTH_COMPONENT,
      type: gl.UNSIGNED_INT,
      minFilter: gl.NEAREST,
      magFilter: gl.NEAREST,
      wrap: gl.CLAMP_TO_EDGE,
    });
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthObj, 0);
  } else {
    depthObj = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthObj);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthObj);
  }

  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (status !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error(`Framebuffer incomplete: 0x${status.toString(16)}`);
  }

  return { fbo, colorTex, depthObj, width, height, isDepthTexture: depthTexture };
}

export function deleteFramebuffer(gl, fboObj) {
  if (!fboObj) return;
  if (fboObj.colorTex) gl.deleteTexture(fboObj.colorTex);
  if (fboObj.depthObj) {
    if (fboObj.isDepthTexture) gl.deleteTexture(fboObj.depthObj);
    else gl.deleteRenderbuffer(fboObj.depthObj);
  }
  if (fboObj.fbo) gl.deleteFramebuffer(fboObj.fbo);
}

export function createShadowFramebuffer(gl, size) {
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);

  const depthTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, depthTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthTex, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);

  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (status !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error(`Shadow FBO incomplete: 0x${status.toString(16)}`);
  }
  return { fbo, depthTex, size };
}
