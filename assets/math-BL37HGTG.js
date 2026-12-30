import{t as e}from"./preload-helper-Tajvzt7p.js";var t;async function n(){let n=await e(()=>import(`./raster-hdr-CphlQy3U.js`),[],import.meta.url);return t=n,n}function r(){if(!t)throw Error(`HDR pipeline constructed before loading its runtime`);return t}var i=`
        fn srgbToLinear(c: vec3<f32>) -> vec3<f32> {
          let lo = c / 12.92;
          let hi = pow((max(c, vec3<f32>(0.0)) + 0.055) / 1.055, vec3<f32>(2.4));
          return select(hi, lo, c <= vec3<f32>(0.04045));
        }

        fn linearToSrgb(c: vec3<f32>) -> vec3<f32> {
          let lo = c * 12.92;
          let hi = 1.055 * pow(max(c, vec3<f32>(0.0)), vec3<f32>(1.0 / 2.4)) - 0.055;
          return select(hi, lo, c <= vec3<f32>(0.0031308));
        }

        fn neutralCompress(cIn: vec3<f32>) -> vec3<f32> {
          let startCompression = 0.76;
          let desaturation = 0.15;
          let c = max(cIn, vec3<f32>(0.0));
          let peak = max(c.r, max(c.g, c.b));
          if (peak < startCompression) { return c; }
          let d = 1.0 - startCompression;
          let newPeak = 1.0 - d * d / (peak + d - startCompression);
          let g = 1.0 - 1.0 / (desaturation * (peak - newPeak) + 1.0);
          return mix(c * (newPeak / peak), vec3<f32>(newPeak), g);
        }
        const rasterSceneLinear = false;

        fn rasterDisplayColor(color: vec3<f32>) -> vec3<f32> {
          if (rasterSceneLinear) { return srgbToLinear(color); }
          return color;
        }

        fn rasterSceneColor(color: vec3<f32>) -> vec3<f32> {
          if (rasterSceneLinear) { return color; }
          return linearToSrgb(clamp(neutralCompress(color), vec3<f32>(0.0), vec3<f32>(1.0)));
        }
`;function a(e,t){if(t!==`rgba16float`)return e;let n=e.replace(`const rasterSceneLinear = false;`,`const rasterSceneLinear = true;`);return e.includes(`fn surfaceSpecular(`)?r().shadeHdrSurface(n):n}var o=1e-12;function s(e){return Number.isFinite(e)?e:0}var c=34028234663852886e22;function l(e){return e>c?c:e<-34028234663852886e22?-34028234663852886e22:e}function u(e,t,n){let r=s(e.x),i=s(e.y),a=s(e.z),c=s(t.x),l=s(t.y),u=s(t.z),d=s(n.x),f=s(n.y),p=s(n.z),m=r-c,h=i-l,g=a-u,_=m*m+h*h+g*g;_>0&&_<1/0||(h=m=0,_=g=1);let v=1/Math.sqrt(_),y=m*v,b=h*v,x=g*v,S=f*x-p*b,C=p*y-d*x,w=d*b-f*y,T=S*S+C*C+w*w,E=d*d+f*f+p*p;if(!(T>o*E&&T<1/0)){let e=+(Math.abs(b)<.5),t=e===1?0:-1;S=e*x-t*b,C=t*y,w=-e*y,T=S*S+C*C+w*w}let D=1/Math.sqrt(T),O=S*D,k=C*D,A=w*D,j=b*A-x*k,M=x*O-y*A,N=y*k-b*O;return{eye:{x:r,y:i,z:a},right:{x:O,y:k,z:A},up:{x:j,y:M,z:N},forward:{x:-y,y:-b,z:-x}}}var d=class{static identity(){let e=new Float32Array(16);return e[0]=1,e[5]=1,e[10]=1,e[15]=1,{m:e}}static perspective(e,t,n,r){let i=1/Math.tan(e/2),a=1/(n-r),o=new Float32Array(16);return o[0]=i/t,o[5]=i,o[10]=(r+n)*a,o[11]=-1,o[14]=2*r*n*a,{m:o}}static orthographicReverseZ(e,t,n,r,i,a){let o=new Float32Array(16),s=1/(e-t),c=1/(n-r),l=1/(a-i);return o[0]=-2*s,o[5]=-2*c,o[10]=l,o[12]=(e+t)*s,o[13]=(r+n)*c,o[14]=a*l,o[15]=1,{m:o}}static perspectiveReverseZ(e,t,n,r){let i=1/Math.tan(e/2),a=new Float32Array(16);return a[0]=i/t,a[5]=i,a[10]=0,a[11]=-1,a[14]=n,{m:a}}static lookAt(e,t,n){let r=u(e,t,n),i=r.eye.x,a=r.eye.y,o=r.eye.z,s=r.right.x,c=r.right.y,d=r.right.z,f=r.up.x,p=r.up.y,m=r.up.z,h=-r.forward.x,g=-r.forward.y,_=-r.forward.z,v=new Float32Array(16);return v[0]=s,v[1]=f,v[2]=h,v[3]=0,v[4]=c,v[5]=p,v[6]=g,v[7]=0,v[8]=d,v[9]=m,v[10]=_,v[11]=0,v[12]=l(-(s*i+c*a+d*o)),v[13]=l(-(f*i+p*a+m*o)),v[14]=l(-(h*i+g*a+_*o)),v[15]=1,{m:v}}static multiply(e,t){let n=new Float32Array(16),r=e.m[0],i=e.m[1],a=e.m[2],o=e.m[3],s=e.m[4],c=e.m[5],l=e.m[6],u=e.m[7],d=e.m[8],f=e.m[9],p=e.m[10],m=e.m[11],h=e.m[12],g=e.m[13],_=e.m[14],v=e.m[15],y=t.m[0],b=t.m[1],x=t.m[2],S=t.m[3],C=t.m[4],w=t.m[5],T=t.m[6],E=t.m[7],D=t.m[8],O=t.m[9],k=t.m[10],A=t.m[11],j=t.m[12],M=t.m[13],N=t.m[14],P=t.m[15];return n[0]=y*r+b*s+x*d+S*h,n[1]=y*i+b*c+x*f+S*g,n[2]=y*a+b*l+x*p+S*_,n[3]=y*o+b*u+x*m+S*v,n[4]=C*r+w*s+T*d+E*h,n[5]=C*i+w*c+T*f+E*g,n[6]=C*a+w*l+T*p+E*_,n[7]=C*o+w*u+T*m+E*v,n[8]=D*r+O*s+k*d+A*h,n[9]=D*i+O*c+k*f+A*g,n[10]=D*a+O*l+k*p+A*_,n[11]=D*o+O*u+k*m+A*v,n[12]=j*r+M*s+N*d+P*h,n[13]=j*i+M*c+N*f+P*g,n[14]=j*a+M*l+N*p+P*_,n[15]=j*o+M*u+N*m+P*v,{m:n}}static invert(e){let t=e.m,n=new Float32Array(16),r=t[0],i=t[1],a=t[2],o=t[3],s=t[4],c=t[5],l=t[6],u=t[7],d=t[8],f=t[9],p=t[10],m=t[11],h=t[12],g=t[13],_=t[14],v=t[15],y=r*c-i*s,b=r*l-a*s,x=r*u-o*s,S=i*l-a*c,C=i*u-o*c,w=a*u-o*l,T=d*g-f*h,E=d*_-p*h,D=d*v-m*h,O=f*_-p*g,k=f*v-m*g,A=p*v-m*_,j=y*A-b*k+x*O+S*D-C*E+w*T;return j?(j=1/j,n[0]=(c*A-l*k+u*O)*j,n[1]=(a*k-i*A-o*O)*j,n[2]=(g*w-_*C+v*S)*j,n[3]=(p*C-f*w-m*S)*j,n[4]=(l*D-s*A-u*E)*j,n[5]=(r*A-a*D+o*E)*j,n[6]=(_*x-h*w-v*b)*j,n[7]=(d*w-p*x+m*b)*j,n[8]=(s*k-c*D+u*T)*j,n[9]=(i*D-r*k-o*T)*j,n[10]=(h*C-g*x+v*y)*j,n[11]=(f*x-d*C-m*y)*j,n[12]=(c*E-s*O-l*T)*j,n[13]=(r*O-i*E+a*T)*j,n[14]=(g*b-h*S-_*y)*j,n[15]=(d*S-f*b+p*y)*j,{m:n}):null}static transformPoint(e,t){let n=e.m[0]*t.x+e.m[4]*t.y+e.m[8]*t.z+e.m[12],r=e.m[1]*t.x+e.m[5]*t.y+e.m[9]*t.z+e.m[13],i=e.m[2]*t.x+e.m[6]*t.y+e.m[10]*t.z+e.m[14],a=e.m[3]*t.x+e.m[7]*t.y+e.m[11]*t.z+e.m[15];return{x:n/a,y:r/a,z:i/a}}static subtract(e,t){return{x:e.x-t.x,y:e.y-t.y,z:e.z-t.z}}static normalize(e){let t=Math.sqrt(e.x*e.x+e.y*e.y+e.z*e.z);return Number.isFinite(t)&&t>1e-10?{x:e.x/t,y:e.y/t,z:e.z/t}:{x:0,y:0,z:0}}static dot(e,t){return e.x*t.x+e.y*t.y+e.z*t.z}static cross(e,t){return{x:e.y*t.z-e.z*t.y,y:e.z*t.x-e.x*t.z,z:e.x*t.y-e.y*t.x}}};export{n as a,a as i,u as n,r as o,i as r,d as t};