function U(e,o,t){const n=e.createProgram();for(const[a,r]of[[e.VERTEX_SHADER,o],[e.FRAGMENT_SHADER,t]]){const i=e.createShader(a);if(e.shaderSource(i,`#version 300 es
precision highp float;
${r}`),e.compileShader(i),!e.getShaderParameter(i,e.COMPILE_STATUS)&&!e.isContextLost())throw new Error(e.getShaderInfoLog(i)??"shader");e.attachShader(n,i)}if(["position","normal","along","flower","part","tint","deep"].forEach((a,r)=>e.bindAttribLocation(n,r,a)),e.linkProgram(n),!e.getProgramParameter(n,e.LINK_STATUS)&&!e.isContextLost())throw new Error(e.getProgramInfoLog(n)??"program");const s=new Map,c=a=>(s.has(a)||s.set(a,e.getUniformLocation(n,a)),s.get(a));return{use:()=>e.useProgram(n),int:(a,r)=>e.uniform1i(c(a),r),set:(a,r)=>{if(typeof r=="number")return e.uniform1f(c(a),r);if(r.length===16)return e.uniformMatrix4fv(c(a),!1,r);if(r.length===2)return e.uniform2fv(c(a),r);if(r.length===4)return e.uniform4fv(c(a),r);e.uniform3fv(c(a),r)}}}function P(e,o,t){const n=e.createVertexArray();e.bindVertexArray(n),e.bindBuffer(e.ARRAY_BUFFER,e.createBuffer()),e.bufferData(e.ARRAY_BUFFER,new Float32Array(o),e.STATIC_DRAW),[3,3,1].forEach((c,a)=>{e.enableVertexAttribArray(a),e.vertexAttribPointer(a,c,e.FLOAT,!1,28,[0,12,24][a])}),e.bindBuffer(e.ELEMENT_ARRAY_BUFFER,e.createBuffer()),e.bufferData(e.ELEMENT_ARRAY_BUFFER,new Uint16Array(t),e.STATIC_DRAW),e.bindVertexArray(null);let s;return{draw:c=>{e.bindVertexArray(n),c===void 0?e.drawElements(e.TRIANGLES,t.length,e.UNSIGNED_SHORT,0):e.drawElementsInstanced(e.TRIANGLES,t.length,e.UNSIGNED_SHORT,0,c)},many:(c,a)=>{e.bindVertexArray(n),e.bindBuffer(e.ARRAY_BUFFER,s??=e.createBuffer()),e.bufferData(e.ARRAY_BUFFER,c,e.STATIC_DRAW);const r=a.reduce((u,m)=>u+m,0);let i=0;a.forEach((u,m)=>{e.enableVertexAttribArray(3+m),e.vertexAttribPointer(3+m,u,e.FLOAT,!1,r*4,i*4),e.vertexAttribDivisor(3+m,1),i+=u}),e.bindVertexArray(null)}}}const z=(e,o)=>[e[1]*o[2]-e[2]*o[1],e[2]*o[0]-e[0]*o[2],e[0]*o[1]-e[1]*o[0]];function F(e,o,t,n){const s=[],c=[];for(let r=0;r<=o;r++)for(let i=0;i<=t;i++){const[u,m]=[r/o,i/t],v=Math.min(1-2*.001,Math.max(2*.001,u)),[y,A,f,d]=[n(v+.001,m),n(v-.001,m),n(v,m+.001),n(v,m-.001)],h=z([y[0]-A[0],y[1]-A[1],y[2]-A[2]],[f[0]-d[0],f[1]-d[1],f[2]-d[2]]),l=Math.hypot(...h)||1;if(s.push(...n(u,m),h[0]/l,h[1]/l,h[2]/l,u),r<o&&i<t){const p=r*(t+1)+i,E=p+t+1;c.push(p,E,p+1,E,E+1,p+1)}}return P(e,s,c)}function B(e,[o,t],n,s){const[c,a,r]=[0,1,2].map(f=>Math.ceil((t[f]-o[f])/n)+1),i=(f,d,h)=>(f*a+d)*r+h,u=new Float32Array(c*a*r);for(let f=0;f<c;f++)for(let d=0;d<a;d++)for(let h=0;h<r;h++)u[i(f,d,h)]=s(o[0]+f*n,o[1]+d*n,o[2]+h*n);const m=[],v=[],y=new Int32Array(u.length).fill(-1);for(let f=0;f<c-1;f++)for(let d=0;d<a-1;d++)for(let h=0;h<r-1;h++){let l=0;for(let T=0;T<8;T++)u[i(f+(T&1),d+(T>>1&1),h+(T>>2))]<0&&l++;if(l===0||l===8)continue;let p=[f,d,h].map((T,x)=>o[x]+(T+.5)*n),E=[0,0,1];for(let T=0;T<2;T++){const[x,M,w]=p,S=[s(x+1,M,w)-s(x-1,M,w),s(x,M+1,w)-s(x,M-1,w),s(x,M,w+1)-s(x,M,w-1)],I=Math.hypot(...S)||1;E=S.map(L=>L/I);const D=s(x,M,w);p=p.map((L,N)=>L-E[N]*D)}y[i(f,d,h)]=m.length/7,m.push(...p,...E,0)}const A=(f,d,h,l,p,E)=>{u[f]<0!=u[d]<0&&(u[f]<0?v.push(h,l,p,h,p,E):v.push(h,p,l,h,E,p))};for(let f=1;f<c-1;f++)for(let d=1;d<a-1;d++)for(let h=1;h<r-1;h++){const l=(E,T,x)=>y[i(f-E,d-T,h-x)],p=i(f,d,h);A(p,i(f+1,d,h),l(0,1,1),l(0,0,1),l(0,0,0),l(0,1,0)),A(p,i(f,d+1,h),l(1,0,1),l(1,0,0),l(0,0,0),l(0,0,1)),A(p,i(f,d,h+1),l(1,1,0),l(0,1,0),l(0,0,0),l(1,0,0))}return P(e,m,v)}function q(e,o,t,n=!0){const s=e.createTexture();return e.activeTexture(e.TEXTURE0+o),e.bindTexture(e.TEXTURE_2D,s),t&&e.texImage2D(e.TEXTURE_2D,0,e.RGBA8,e.RGBA,e.UNSIGNED_BYTE,t),t&&n&&e.generateMipmap(e.TEXTURE_2D),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_S,e.CLAMP_TO_EDGE),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_T,e.CLAMP_TO_EDGE),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,n?e.LINEAR_MIPMAP_LINEAR:e.LINEAR),s}function C(e,o){const t=new Float32Array(16);for(let n=0;n<4;n++)for(let s=0;s<4;s++)t[n*4+s]=e[s]*o[n*4]+e[4+s]*o[n*4+1]+e[8+s]*o[n*4+2]+e[12+s]*o[n*4+3];return t}const G=(e,o,t=0)=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,e,o,t,1]),Z=(e,o=e,t=e)=>new Float32Array([e,0,0,0,0,o,0,0,0,0,t,0,0,0,0,1]);function K(e,o){const[t,n]=[Math.cos(o),Math.sin(o)];return e==="x"?new Float32Array([1,0,0,0,0,t,n,0,0,-n,t,0,0,0,0,1]):e==="y"?new Float32Array([t,0,-n,0,0,1,0,0,n,0,t,0,0,0,0,1]):new Float32Array([t,n,0,0,-n,t,0,0,0,0,1,0,0,0,0,1])}function J(e,o,t){const[n,s]=[t/10,t*6];return C(new Float32Array([2*t/e,0,0,0,0,2*t/o,0,0,0,0,(s+n)/(n-s),-1,0,0,2*s*n/(n-s),0]),G(0,0,-t))}const R=Math.PI/2,_=40;function b(...e){const o=[];for(const t of e)if(t.length===2)o.push(t);else{const[n,s,c,a,r]=t;for(let i=0;i<=14;i++){const u=a+(r-a)*i/14;o.push([n+c*Math.cos(u),s+c*Math.sin(u)])}}return o}function k(e,o,t){let n=1/0;for(let s=1;s<e.length;s++){const c=e[s-1],a=e[s][0]-c[0],r=e[s][1]-c[1],i=((o-c[0])*a+(t-c[1])*r)/(a*a+r*r||1),u=Math.min(1,Math.max(0,i));n=Math.min(n,(o-c[0]-a*u)**2+(t-c[1]-r*u)**2)}return Math.sqrt(n)}const H=(e,o,t)=>{const n=Math.max(t-Math.abs(e-o),0)/t;return Math.min(e,o)-n*n*t/4};function O(e,o){const t=o.map(m=>m.map(([v,y])=>[v,-y])),n=t.flat(),[s,c]=[n.map(([m])=>m),n.map(([,m])=>m)],a=_+24;let[r,i]=[Number.NaN,Number.NaN],u=[];return B(e,[[Math.min(...s)-a,Math.min(...c)-a,-a],[Math.max(...s)+a,Math.max(...c)+a,a]],7,(m,v,y)=>((m!==r||v!==i)&&([r,i]=[m,v],u=t.map(A=>k(A,r,i))),u.map(A=>Math.hypot(A,y)-_).reduce((A,f)=>H(A,f,26))))}const X=[[b([60,281],[60,40]),b([80,40],[124,40],[124,99,59,-R,R],[80,158]),b([80,158],[138,158],[138,219.5,61.5,-R,R],[80,281])],[b([293,281],[293,40])],[b([834,281],[834,218],[886,218,52,Math.PI,2*Math.PI],[938,281]),b([938,218],[990,218,52,Math.PI,2*Math.PI],[1042,281])]],V=(e,o=30,t=22)=>F(e,o,t,(n,s)=>{const c=n<.64?Math.sin(n/.64*R)**.86:Math.sqrt(Math.max(0,1-((n-.64)/.36)**2)),a=s*2*Math.PI,r=.285*c;return[Math.cos(a)*r,n,Math.sin(a)*r*.42+.16*n*n-.1*Math.cos(a*2)*r*n]}),W=(e,o=26,t=40)=>F(e,o,t,(n,s)=>{const[c,a]=[n*Math.PI,s*2*Math.PI];return[Math.sin(c)*Math.cos(a),Math.cos(c),-Math.sin(c)*Math.sin(a)]}),Y=`
in vec3 position, normal;
in float along;
uniform mat4 uEye, uPlace;
uniform vec3 uTint, uDeep;
out vec3 vAt, vNormal, vOwn, vTint, vDeep;
out vec4 vCell;
out float vAlong;
void main() {
	vec4 at = uPlace * vec4(position, 1.);
	vAt = at.xyz; vOwn = position; vAlong = along; vTint = uTint; vDeep = uDeep;
	vCell = vec4(0., 0., 1., 1.);
	// Placed with the same scale in every direction or nearly: enough for the light.
	vNormal = mat3(uPlace) * normal;
	gl_Position = uEye * at;
}`,Q={color:0,porcelain:1,night:2,silver:3},j=`
in vec3 vAt, vNormal, vOwn, vTint, vDeep;
in vec4 vCell;
in float vAlong;
uniform sampler2D uScene, uSymbol;
uniform vec2 uSize;
uniform vec3 uCamera, uZenith, uHorizon, uGround, uLamp, uLook;
uniform float uMilk, uBend, uSolid, uBehind, uGlow, uTime;
uniform int uFinish, uPart;
out vec4 color;

// What the glass reflects: the sky of the hour, and the two big lamps of a studio.
vec3 room(vec3 d) {
	float h = d.y * .5 + .5;
	return mix(mix(uGround, uHorizon, smoothstep(.18, .5, h)), uZenith, smoothstep(.5, .92, h));
}
float lamps(vec3 d) {
	float top = smoothstep(.58, .66, d.y) * smoothstep(.97, .9, d.y) * smoothstep(-.78, -.62, d.x) * smoothstep(.62, .46, d.x);
	float side = smoothstep(.78, .85, d.x) * smoothstep(-.4, -.22, d.y) * smoothstep(.6, .42, d.y);
	float spark = pow(max(dot(d, normalize(vec3(-.42, .78, .46))), 0.), 90.);
	return top * .8 + side * .45 + spark * 2.4;
}

void main() {
	vec2 uv = gl_FragCoord.xy / uSize;
	vec4 here = texture(uScene, uv);
	float alpha = uSolid * (1. - uBehind * here.a);
	if (alpha < .01) discard;
	vec3 n = normalize(vNormal), v = normalize(uCamera - vAt);
	if (dot(n, v) < 0.) n = -n;
	float facing = clamp(dot(n, v), 0., 1.), edge = 1. - facing;
	vec3 mirror = reflect(-v, n);
	vec3 shine = room(mirror);
	float lit = lamps(mirror);
	float fresnel = .04 + .96 * pow(edge, 4.);
	vec3 tint = mix(vDeep, vTint, clamp(vAlong * 1.15 + .1, 0., 1.));

	if (uPart == 1) {
		// An eye: dark glass, with a pupil that is always on the side it looks to.
		float toward = dot(normalize(vOwn), normalize(vec3(uLook.xy, 1.15)));
		vec3 c = mix(vec3(.05, .04, .16), vDeep * .3, .25) + shine * (fresnel * .7 + .03);
		c = mix(c, vec3(1.) - .1 * smoothstep(1., .92, toward), smoothstep(.918, .928, toward) * uLook.z);
		c += uLamp * lit * (.1 + fresnel);
		color = vec4(c * alpha, alpha);
		return;
	}

	vec4 mark = vec4(0);
	if (uPart == 2) {
		// The middle of a program's flower, with its symbol in front.
		vec2 s = vOwn.xy * vec2(.5, -.5) / .78 + .5;
		if (vOwn.z > 0. && s == clamp(s, 0., 1.)) mark = texture(uSymbol, vCell.xy + s * vCell.zw);
	}

	vec3 c;
	if (uFinish == 1) {
		float light = .62 + .38 * dot(n, normalize(vec3(-.35, .8, .55)));
		c = mix(vec3(.70, .72, .82), vec3(1.), light) * mix(vec3(1), uHorizon, .1);
		c = mix(c, c * mix(vec3(1), tint, .55), pow(edge, 1.5) * .6) + shine * fresnel * .35;
		c += uLamp * lit * (.1 + fresnel * .5);
	} else if (uFinish == 2) {
		c = vec3(.022, .024, .04) + tint * .05 + shine * (fresnel + .05);
		c += tint * pow(edge, 2.6) * .8;
		c += uLamp * lit * (.13 + fresnel * .6);
	} else if (uFinish == 3) {
		float grey = dot(shine, vec3(.3, .55, .15));
		c = mix(vec3(grey), shine, .3) * .8 + .14;
		c *= .55 + .55 * smoothstep(-.5, .8, n.y);
		c += uLamp * lit * .55 + pow(edge, 3.) * .2;
	} else {
		// Glass: what is behind, bent more towards the edges and apart by colors.
		vec2 bend = -n.xy * uBend * (.35 + edge * 1.25) / uSize;
		float soft = 1. + uMilk * 3.;
		vec3 through = vec3(
			textureLod(uScene, uv + bend * .9, soft).r,
			textureLod(uScene, uv + bend, soft).g,
			textureLod(uScene, uv + bend * 1.12, soft).b
		);
		c = through * mix(vec3(1), tint, .35 + .65 * facing) * 1.12;
		// Its own body: the light that stays inside, more where it goes out.
		float inside = .55 + .45 * dot(n, normalize(vec3(-.25, .85, .45)));
		c = mix(c, mix(tint, vec3(1), .12) * (.6 + .5 * inside), uMilk);
		c += tint * pow(max(dot(n, normalize(vec3(.2, -.9, .25))), 0.), 2.4) * .5;
		c = mix(c, shine, fresnel * .7);
		// The rainbow of a thin film, only near the rim.
		vec3 film = .5 + .5 * cos(6.2832 * (vec3(0., .33, .67) + facing * 1.7 + vAlong * .6 + uTime * .02));
		c += film * pow(edge, 2.) * .36;
		c += (tint * .4 + .6) * smoothstep(.5, 1., edge) * .3;
		c += uLamp * lit * (.17 + fresnel * .8);
	}
	c += tint * uGlow * (.35 + .65 * facing);
	c = mix(c, mark.rgb / max(mark.a, .001), mark.a * .97);
	color = vec4(min(c, vec3(1.3)) * alpha, alpha);
}`,g=e=>{const o=/^#(.)(.)(.)$/.test(e)?e.replace(/[^#]/g,"$&$&"):e;return[1,3,5].map(t=>Number.parseInt(o.slice(t,t+2),16)/255)};function $(e,o,t){e.use(),e.int("uScene",t.scene),e.int("uSymbol",t.symbol),e.set("uEye",o.eye),e.set("uCamera",o.camera),e.set("uSize",o.size),e.set("uZenith",o.zenith),e.set("uHorizon",o.horizon),e.set("uGround",o.ground),e.set("uLamp",o.lamp),e.set("uTime",o.time)}function ee(e,o){const t=U(e,Y,j),n=X.map(r=>O(e,r)),s={petal:V(e),ball:W(e)};let c=1;const a=(r,i,u,m=0,v=[0,0,1])=>{t.set("uPlace",i),t.set("uTint",u.tint),t.set("uDeep",u.deep),t.set("uMilk",u.milk??.2),t.set("uBend",(u.bend??40)*c),t.set("uSolid",u.solid??1),t.set("uBehind",u.behind??0),t.set("uGlow",u.glow??0),t.set("uLook",v),t.int("uFinish",u.finish??0),t.int("uPart",m),r.draw()};return{begin(r){c=r.ratio,$(t,r,o),e.enable(e.DEPTH_TEST),e.enable(e.CULL_FACE),e.enable(e.BLEND),e.blendFunc(e.ONE,e.ONE_MINUS_SRC_ALPHA)},end(){e.disable(e.DEPTH_TEST),e.disable(e.CULL_FACE),e.disable(e.BLEND)},letter:(r,i,u)=>a(n[r],i,u),petal:(r,i)=>a(s.petal,r,i),ball:(r,i)=>a(s.ball,r,i),eye:(r,i,u)=>a(s.ball,r,i,1,u),heart:(r,i)=>a(s.ball,r,i,2)}}export{Q as F,j as L,V as a,W as b,$ as c,ee as d,C as e,K as f,Z as g,g as h,J as l,G as m,U as p,F as s,q as t};
