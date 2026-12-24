// The WebGL side of the ring: one triangle over the whole canvas, the cards as layers of one texture.
import { FRAGMENT, VERTEX } from "./shader.ts";

export interface Frame { readonly poses: Float32Array; readonly glows: Float32Array; readonly shapes: Float32Array; readonly unit: number; readonly mix: number; readonly ground: readonly [number, number, number] }
export interface Surface { readonly upload: (cards: readonly HTMLCanvasElement[]) => void; readonly draw: (f: Frame) => void; readonly free: () => void }

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source); gl.compileShader(shader);
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
}
function link(gl: WebGL2RenderingContext): WebGLProgram | null {
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX), fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  if (!vertex || !fragment) return null;
  const program = gl.createProgram();
  gl.attachShader(program, vertex); gl.attachShader(program, fragment); gl.bindAttribLocation(program, 0, "aPos"); gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

/** Null where WebGL 2 is missing; the page then shows the number as plain text. */
export function openSurface(canvas: HTMLCanvasElement): Surface | null {
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, premultipliedAlpha: false }), program = gl && link(gl);
  if (!gl || !program) return null;
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const texture = gl.createTexture(), sharp = gl.getExtension("EXT_texture_filter_anisotropic"), array = gl.TEXTURE_2D_ARRAY, at = (name: string) => gl.getUniformLocation(program, name);
  const place = { tex: at("uTex"), res: at("uRes"), unit: at("uUnit"), pose: at("uPose"), glow: at("uGlowCol"), shape: at("uGlowShape"), bg: at("uBg"), warp: at("uWarp"), mix: at("uMix") };
  return {
    upload(cards) {
      const [first] = cards;
      if (!first) return;
      gl.bindTexture(array, texture);
      gl.texImage3D(array, 0, gl.RGBA8, first.width, first.height, cards.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      cards.forEach((card, i) => { gl.texSubImage3D(array, 0, 0, 0, i, card.width, card.height, 1, gl.RGBA, gl.UNSIGNED_BYTE, card); });
      gl.generateMipmap(array);
      for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(array, name, value);
      if (sharp) gl.texParameterf(array, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    },
    draw({ poses, glows, shapes, unit, mix, ground }) {
      gl.viewport(0, 0, canvas.width, canvas.height); gl.useProgram(program); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(array, texture);
      gl.uniform1i(place.tex, 0); gl.uniform2f(place.res, canvas.width, canvas.height); gl.uniform1f(place.unit, unit); gl.uniform4fv(place.pose, poses); gl.uniform3fv(place.glow, glows); gl.uniform3fv(place.shape, shapes);
      gl.uniform3f(place.bg, ground[0] / 255, ground[1] / 255, ground[2] / 255); gl.uniform1f(place.warp, 1); gl.uniform1f(place.mix, mix); gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    free() { gl.deleteTexture(texture); gl.deleteProgram(program); },
  };
}
