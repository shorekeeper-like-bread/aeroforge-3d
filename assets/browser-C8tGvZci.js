var t=Object.defineProperty,e=(e,n)=>{for(var r in n)t(e,r,{get:n[r],enumerable:!0})},n={};e(n,{analyzeMetafile:()=>le,analyzeMetafileSync:()=>tt,build:()=>ae,buildSync:()=>ue,context:()=>oe,default:()=>st,formatMessages:()=>ce,formatMessagesSync:()=>et,initialize:()=>at,stop:()=>nt,transform:()=>se,transformSync:()=>de,version:()=>ie});function r(e){let t=e=>{if(e===null)n.write8(0);else if(typeof e==`boolean`)n.write8(1),n.write8(+e);else if(typeof e==`number`)n.write8(2),n.write32(e|0);else if(typeof e==`string`)n.write8(3),n.write(a(e));else if(e instanceof Uint8Array)n.write8(4),n.write(e);else if(e instanceof Array){n.write8(5),n.write32(e.length);for(let n of e)t(n)}else{let r=Object.keys(e);n.write8(6),n.write32(r.length);for(let i of r)n.write(a(i)),t(e[i])}},n=new i;return n.write32(0),n.write32(e.id<<1|!e.isRequest),t(e.value),l(n.buf,n.len-4,0),n.buf.subarray(0,n.len)}var i=class{constructor(e=new Uint8Array(1024)){this.buf=e,this.len=0,this.ptr=0}_write(e){if(this.len+e>this.buf.length){let t=new Uint8Array((this.len+e)*2);t.set(this.buf),this.buf=t}return this.len+=e,this.len-e}write8(e){let t=this._write(1);this.buf[t]=e}write32(e){let t=this._write(4);l(this.buf,e,t)}write(e){let t=this._write(4+e.length);l(this.buf,e.length,t),this.buf.set(e,t+4)}_read(e){if(this.ptr+e>this.buf.length)throw Error(`Invalid packet`);return this.ptr+=e,this.ptr-e}read8(){return this.buf[this._read(1)]}read32(){return c(this.buf,this._read(4))}read(){let e=this.read32(),t=new Uint8Array(e),n=this._read(t.length);return t.set(this.buf.subarray(n,n+e)),t}},a,o,s;if(typeof TextEncoder<`u`&&typeof TextDecoder<`u`){let e=new TextEncoder,t=new TextDecoder;a=t=>e.encode(t),o=e=>t.decode(e),s=`new TextEncoder().encode("")`}else if(typeof Buffer<`u`)a=e=>Buffer.from(e),o=e=>{let{buffer:t,byteOffset:n,byteLength:r}=e;return Buffer.from(t,n,r).toString()},s=`Buffer.from("")`;else throw Error(`No UTF-8 codec found`);if(!(a(``)instanceof Uint8Array))throw Error(`Invariant violation: "${s} instanceof Uint8Array" is incorrectly false

This indicates that your JavaScript environment is broken. You cannot use
esbuild in this environment because esbuild relies on this invariant. This
is not a problem with esbuild. You need to fix your environment instead.
`);function c(e,t){return(e[t++]|e[t++]<<8|e[t++]<<16|e[t++]<<24)>>>0}function l(e,t,n){e[n++]=t,e[n++]=t>>8,e[n++]=t>>16,e[n++]=t>>24}var u=String.fromCharCode;function d(e,t,n){let r=e[t],i=1,a=0;for(let n=0;n<t;n++)e[n]===10?(i++,a=0):a++;throw SyntaxError(n||(t===e.length?`Unexpected end of input while parsing JSON`:r>=32&&r<=126?`Unexpected character ${u(r)} in JSON at position ${t} (line ${i}, column ${a})`:`Unexpected byte 0x${r.toString(16)} in JSON at position ${t} (line ${i}, column ${a})`))}function f(e){if(!(e instanceof Uint8Array))throw Error(`JSON input must be a Uint8Array`);let t=[],n=[],r=[],i=e.length,a=null,o=0,s,c=0;for(;c<i;){let l=e[c++],f;if(!(l<=32)){switch(o===2&&a===null&&l!==34&&l!==125&&d(e,--c),l){case 116:(e[c++]!==114||e[c++]!==117||e[c++]!==101)&&d(e,--c),f=!0;break;case 102:(e[c++]!==97||e[c++]!==108||e[c++]!==115||e[c++]!==101)&&d(e,--c),f=!1;break;case 110:(e[c++]!==117||e[c++]!==108||e[c++]!==108)&&d(e,--c),f=null;break;case 45:case 46:case 48:case 49:case 50:case 51:case 52:case 53:case 54:case 55:case 56:case 57:{let t=c;for(f=u(l),l=e[c];;){switch(l){case 43:case 45:case 46:case 48:case 49:case 50:case 51:case 52:case 53:case 54:case 55:case 56:case 57:case 101:case 69:f+=u(l),l=e[++c];continue}break}f=+f,isNaN(f)&&d(e,--t,`Invalid number`);break}case 34:for(f=``;c>=i&&d(e,i),(l=e[c++])!==34;)if(l===92)switch(e[c++]){case 34:f+=`"`;break;case 47:f+=`/`;break;case 92:f+=`\\`;break;case 98:f+=`\b`;break;case 102:f+=`\f`;break;case 110:f+=`
`;break;case 114:f+=`\r`;break;case 116:f+=`	`;break;case 117:{let t=0;for(let n=0;n<4;n++)l=e[c++],t<<=4,l>=48&&l<=57?t|=l-48:l>=97&&l<=102?t|=l+-87:l>=65&&l<=70?t|=l+-55:d(e,--c);f+=u(t);break}default:d(e,--c)}else if(l<=127)f+=u(l);else if((l&224)==192)f+=u((l&31)<<6|e[c++]&63);else if((l&240)==224)f+=u((l&15)<<12|(e[c++]&63)<<6|e[c++]&63);else if((l&248)==240){let t=(l&7)<<18|(e[c++]&63)<<12|(e[c++]&63)<<6|e[c++]&63;t>65535&&(t-=65536,f+=u(t>>10&1023|55296),t=56320|t&1023),f+=u(t)}f[0];break;case 91:f=[],t.push(a),n.push(s),r.push(o),a=null,s=f,o=1;continue;case 123:f={},t.push(a),n.push(s),r.push(o),a=null,s=f,o=2;continue;case 93:o!==1&&d(e,--c),f=s,a=t.pop(),s=n.pop(),o=r.pop();break;case 125:o!==2&&d(e,--c),f=s,a=t.pop(),s=n.pop(),o=r.pop();break;default:d(e,--c)}for(l=e[c];l<=32;)l=e[++c];switch(o){case 0:if(c===i)return f;break;case 1:if(s.push(f),l===44){c++;continue}if(l===93)continue;break;case 2:if(a===null){if(a=f,l===58){c++;continue}}else{if(s[a]=f,a=null,l===44){c++;continue}if(l===125)continue}}break}}d(e,c)}var p=JSON.stringify,m=`warning`,h=`silent`;function g(e,t){let n=[];for(let r of e){if(L(r,t),r.indexOf(`,`)>=0)throw Error(`Invalid ${t}: ${r}`);n.push(r)}return n.join(`,`)}var _=()=>null,v=e=>typeof e==`boolean`?null:`a boolean`,y=e=>typeof e==`string`?null:`a string`,b=e=>e instanceof RegExp?null:`a RegExp object`,x=e=>typeof e==`number`&&e===(e|0)?null:`an integer`,S=e=>typeof e==`number`&&e===(e|0)&&e>=0&&e<=65535?null:`a valid port number`,C=e=>typeof e==`function`?null:`a function`,w=e=>Array.isArray(e)?null:`an array`,T=e=>Array.isArray(e)&&e.every(e=>typeof e==`string`)?null:`an array of strings`,E=e=>typeof e==`object`&&e&&!Array.isArray(e)?null:`an object`,D=e=>typeof e==`object`&&e?null:`an array or an object`,O=e=>e instanceof WebAssembly.Module?null:`a WebAssembly.Module`,k=e=>typeof e==`object`&&!Array.isArray(e)?null:`an object or null`,ee=e=>typeof e==`string`||typeof e==`boolean`?null:`a string or a boolean`,A=e=>typeof e==`string`||typeof e==`object`&&e&&!Array.isArray(e)?null:`a string or an object`,j=e=>typeof e==`string`||Array.isArray(e)&&e.every(e=>typeof e==`string`)?null:`a string or an array of strings`,M=e=>typeof e==`string`||e instanceof Uint8Array?null:`a string or a Uint8Array`,N=e=>typeof e==`string`||e instanceof URL?null:`a string or a URL`;function P(e,t,n,r){let i=e[n];if(t[n+``]=!0,i===void 0)return;let a=r(i);if(a!==null)throw Error(`${p(n)} must be ${a}`);return i}function F(e,t,n){for(let r in e)if(!(r in t))throw Error(`Invalid option ${n}: ${p(r)}`)}function te(e){let t;if(e!==void 0){t=Object.create(null);for(let n in e){let r=e[n];if(typeof r==`string`||r===!1)t[n]=r;else throw Error(`Expected ${p(n)} in mangle cache to map to either a string or false`)}}return t}function I(e,t,n,r,i){let a=P(t,n,`color`,v),o=P(t,n,`logLevel`,y),s=P(t,n,`logLimit`,x),c=P(t,n,`logStyle`,y);a===void 0?r&&e.push(`--color=true`):e.push(`--color=${a}`),e.push(`--log-level=${o||i}`),e.push(`--log-limit=${s||0}`),c&&e.push(`--log-style=${c}`)}function L(e,t,n){if(typeof e!=`string`)throw Error(`Expected value for ${t}${n===void 0?``:` `+p(n)} to be a string, got ${typeof e} instead`);return e}function R(e,t,n){let r=P(t,n,`legalComments`,y),i=P(t,n,`sourceRoot`,y),a=P(t,n,`sourcesContent`,v),o=P(t,n,`target`,j),s=P(t,n,`format`,y),c=P(t,n,`globalName`,y),l=P(t,n,`mangleProps`,b),u=P(t,n,`reserveProps`,b),d=P(t,n,`mangleQuoted`,v),f=P(t,n,`minify`,v),m=P(t,n,`minifySyntax`,v),h=P(t,n,`minifyWhitespace`,v),_=P(t,n,`minifyIdentifiers`,v),S=P(t,n,`lineLimit`,x),C=P(t,n,`drop`,T),w=P(t,n,`dropLabels`,T),D=P(t,n,`charset`,y),O=P(t,n,`treeShaking`,v),k=P(t,n,`ignoreAnnotations`,v),ee=P(t,n,`jsx`,y),M=P(t,n,`jsxFactory`,y),N=P(t,n,`jsxFragment`,y),F=P(t,n,`jsxImportSource`,y),te=P(t,n,`jsxDev`,v),I=P(t,n,`jsxSideEffects`,v),R=P(t,n,`define`,E),z=P(t,n,`logOverride`,E),B=P(t,n,`supported`,E),V=P(t,n,`pure`,T),H=P(t,n,`keepNames`,v),U=P(t,n,`platform`,y),W=P(t,n,`tsconfigRaw`,A),G=P(t,n,`absPaths`,T);if(r&&e.push(`--legal-comments=${r}`),i!==void 0&&e.push(`--source-root=${i}`),a!==void 0&&e.push(`--sources-content=${a}`),o&&e.push(`--target=${g(Array.isArray(o)?o:[o],`target`)}`),s&&e.push(`--format=${s}`),c&&e.push(`--global-name=${c}`),U&&e.push(`--platform=${U}`),W&&e.push(`--tsconfig-raw=${typeof W==`string`?W:JSON.stringify(W)}`),f&&e.push(`--minify`),m&&e.push(`--minify-syntax`),h&&e.push(`--minify-whitespace`),_&&e.push(`--minify-identifiers`),S&&e.push(`--line-limit=${S}`),D&&e.push(`--charset=${D}`),O!==void 0&&e.push(`--tree-shaking=${O}`),k&&e.push(`--ignore-annotations`),C)for(let t of C)e.push(`--drop:${L(t,`drop`)}`);if(w&&e.push(`--drop-labels=${g(w,`drop label`)}`),G&&e.push(`--abs-paths=${g(G,`abs paths`)}`),l&&e.push(`--mangle-props=${Z(l)}`),u&&e.push(`--reserve-props=${Z(u)}`),d!==void 0&&e.push(`--mangle-quoted=${d}`),ee&&e.push(`--jsx=${ee}`),M&&e.push(`--jsx-factory=${M}`),N&&e.push(`--jsx-fragment=${N}`),F&&e.push(`--jsx-import-source=${F}`),te&&e.push(`--jsx-dev`),I&&e.push(`--jsx-side-effects`),R)for(let t in R){if(t.indexOf(`=`)>=0)throw Error(`Invalid define: ${t}`);e.push(`--define:${t}=${L(R[t],`define`,t)}`)}if(z)for(let t in z){if(t.indexOf(`=`)>=0)throw Error(`Invalid log override: ${t}`);e.push(`--log-override:${t}=${L(z[t],`log override`,t)}`)}if(B)for(let t in B){if(t.indexOf(`=`)>=0)throw Error(`Invalid supported: ${t}`);let n=B[t];if(typeof n!=`boolean`)throw Error(`Expected value for supported ${p(t)} to be a boolean, got ${typeof n} instead`);e.push(`--supported:${t}=${n}`)}if(V)for(let t of V)e.push(`--pure:${L(t,`pure`)}`);H&&e.push(`--keep-names`)}function z(e,t,n,r){let i=[],a=Object.create(null);I(i,t,a,n,r),R(i,t,a);let o=P(t,a,`sourcemap`,ee),s=P(t,a,`sourcefile`,y),c=P(t,a,`loader`,y),l=P(t,a,`banner`,y),u=P(t,a,`footer`,y),d=P(t,a,`mangleCache`,E);return F(t,a,`in ${e}() call`),o&&i.push(`--sourcemap=${o===!0?`external`:o}`),s&&i.push(`--sourcefile=${s}`),c&&i.push(`--loader=${c}`),l&&i.push(`--banner=${l}`),u&&i.push(`--footer=${u}`),{flags:i,mangleCache:te(d)}}var B=async(e,t,n,r,i,o,s,c,l)=>{let u=[],d=[],f={},m={},h=[],g=0,x=0,S=[],D=!1;c=[...c];for(let n of c){let a={};if(typeof n!=`object`)throw Error(`Plugin at index ${x} must be an object`);let o=P(n,a,`name`,y);if(typeof o!=`string`||o===``)throw Error(`Plugin at index ${x} is missing a name`);try{let c=P(n,a,`setup`,C);if(typeof c!=`function`)throw Error(`Plugin is missing a setup function`);F(n,a,`on plugin ${p(o)}`);let v={name:o,onStart:!1,onEnd:!1,onResolve:[],onLoad:[]};x++;let w=c({initialOptions:s,resolve:(n,i={})=>{if(!D)throw Error(`Cannot call "resolve" before plugin setup has completed`);if(typeof n!=`string`)throw Error(`The path to resolve must be a string`);let a=Object.create(null),s=P(i,a,`pluginName`,y),c=P(i,a,`importer`,y),u=P(i,a,`namespace`,y),d=P(i,a,`resolveDir`,y),f=P(i,a,`kind`,y),p=P(i,a,`pluginData`,_),m=P(i,a,`with`,E);return F(i,a,`in resolve() call`),new Promise((i,a)=>{let h={command:`resolve`,path:n,key:e,pluginName:o};if(s!=null&&(h.pluginName=s),c!=null&&(h.importer=c),u!=null&&(h.namespace=u),d!=null&&(h.resolveDir=d),f!=null)h.kind=f;else throw Error(`Must specify "kind" when calling "resolve"`);p!=null&&(h.pluginData=l.store(p)),m!=null&&(h.with=X(m,`with`)),t(r,h,(e,t)=>{e===null?i({errors:K(t.errors,l),warnings:K(t.warnings,l),path:t.path,external:t.external,sideEffects:t.sideEffects,namespace:t.namespace,suffix:t.suffix,pluginData:l.load(t.pluginData)}):a(Error(e))})})},onStart(e){let t=H(Error(`This error came from the "onStart" callback registered here:`),i,`onStart`);u.push({name:o,callback:e,note:t}),v.onStart=!0},onEnd(e){let t=H(Error(`This error came from the "onEnd" callback registered here:`),i,`onEnd`);d.push({name:o,callback:e,note:t}),v.onEnd=!0},onResolve(e,t){let n=H(Error(`This error came from the "onResolve" callback registered here:`),i,`onResolve`),r={},a=P(e,r,`filter`,b),s=P(e,r,`namespace`,y);if(F(e,r,`in onResolve() call for plugin ${p(o)}`),a==null)throw Error(`onResolve() call is missing a filter`);let c=g++;f[c]={name:o,callback:t,note:n},v.onResolve.push({id:c,filter:Z(a),namespace:s||``})},onLoad(e,t){let n=H(Error(`This error came from the "onLoad" callback registered here:`),i,`onLoad`),r={},a=P(e,r,`filter`,b),s=P(e,r,`namespace`,y);if(F(e,r,`in onLoad() call for plugin ${p(o)}`),a==null)throw Error(`onLoad() call is missing a filter`);let c=g++;m[c]={name:o,callback:t,note:n},v.onLoad.push({id:c,filter:Z(a),namespace:s||``})},onDispose(e){h.push(e)},esbuild:i.esbuild});w&&await w,S.push(v)}catch(e){return{ok:!1,error:e,pluginName:o}}}o[`on-start`]=async(e,t)=>{l.clear();let r={errors:[],warnings:[]};await Promise.all(u.map(async({name:e,callback:t,note:n})=>{try{let n=await t();if(n!=null){if(typeof n!=`object`)throw Error(`Expected onStart() callback in plugin ${p(e)} to return an object`);let t={},i=P(n,t,`errors`,w),a=P(n,t,`warnings`,w);F(n,t,`from onStart() callback in plugin ${p(e)}`),i!=null&&r.errors.push(...J(i,`errors`,l,e,void 0)),a!=null&&r.warnings.push(...J(a,`warnings`,l,e,void 0))}}catch(t){r.errors.push(U(t,i,l,n&&n(),e))}})),n(e,r)},o[`on-resolve`]=async(e,t)=>{let r={},a=``,o,s;for(let e of t.ids)try{({name:a,callback:o,note:s}=f[e]);let n=await o({path:t.path,importer:t.importer,namespace:t.namespace,resolveDir:t.resolveDir,kind:t.kind,pluginData:l.load(t.pluginData),with:t.with});if(n!=null){if(typeof n!=`object`)throw Error(`Expected onResolve() callback in plugin ${p(a)} to return an object`);let t={},i=P(n,t,`pluginName`,y),o=P(n,t,`path`,y),s=P(n,t,`namespace`,y),c=P(n,t,`suffix`,y),u=P(n,t,`external`,v),d=P(n,t,`sideEffects`,v),f=P(n,t,`pluginData`,_),m=P(n,t,`errors`,w),h=P(n,t,`warnings`,w),g=P(n,t,`watchFiles`,T),b=P(n,t,`watchDirs`,T);F(n,t,`from onResolve() callback in plugin ${p(a)}`),r.id=e,i!=null&&(r.pluginName=i),o!=null&&(r.path=o),s!=null&&(r.namespace=s),c!=null&&(r.suffix=c),u!=null&&(r.external=u),d!=null&&(r.sideEffects=d),f!=null&&(r.pluginData=l.store(f)),m!=null&&(r.errors=J(m,`errors`,l,a,void 0)),h!=null&&(r.warnings=J(h,`warnings`,l,a,void 0)),g!=null&&(r.watchFiles=Y(g,`watchFiles`)),b!=null&&(r.watchDirs=Y(b,`watchDirs`));break}}catch(t){r={id:e,errors:[U(t,i,l,s&&s(),a)]};break}n(e,r)},o[`on-load`]=async(e,t)=>{let r={},o=``,s,c;for(let e of t.ids)try{({name:o,callback:s,note:c}=m[e]);let n=await s({path:t.path,namespace:t.namespace,suffix:t.suffix,pluginData:l.load(t.pluginData),with:t.with});if(n!=null){if(typeof n!=`object`)throw Error(`Expected onLoad() callback in plugin ${p(o)} to return an object`);let t={},i=P(n,t,`pluginName`,y),s=P(n,t,`contents`,M),c=P(n,t,`resolveDir`,y),u=P(n,t,`pluginData`,_),d=P(n,t,`loader`,y),f=P(n,t,`errors`,w),m=P(n,t,`warnings`,w),h=P(n,t,`watchFiles`,T),g=P(n,t,`watchDirs`,T);F(n,t,`from onLoad() callback in plugin ${p(o)}`),r.id=e,i!=null&&(r.pluginName=i),s instanceof Uint8Array?r.contents=s:s!=null&&(r.contents=a(s)),c!=null&&(r.resolveDir=c),u!=null&&(r.pluginData=l.store(u)),d!=null&&(r.loader=d),f!=null&&(r.errors=J(f,`errors`,l,o,void 0)),m!=null&&(r.warnings=J(m,`warnings`,l,o,void 0)),h!=null&&(r.watchFiles=Y(h,`watchFiles`)),g!=null&&(r.watchDirs=Y(g,`watchDirs`));break}}catch(t){r={id:e,errors:[U(t,i,l,c&&c(),o)]};break}n(e,r)};let O=(e,t)=>t([],[]);return d.length>0&&(O=(e,t)=>{(async()=>{let n=[],r=[];for(let{name:t,callback:a,note:o}of d){let s,c;try{let n=await a(e);if(n!=null){if(typeof n!=`object`)throw Error(`Expected onEnd() callback in plugin ${p(t)} to return an object`);let e={},r=P(n,e,`errors`,w),i=P(n,e,`warnings`,w);F(n,e,`from onEnd() callback in plugin ${p(t)}`),r!=null&&(s=J(r,`errors`,l,t,void 0)),i!=null&&(c=J(i,`warnings`,l,t,void 0))}}catch(e){s=[U(e,i,l,o&&o(),t)]}if(s){n.push(...s);try{e.errors.push(...s)}catch{}}if(c){r.push(...c);try{e.warnings.push(...c)}catch{}}}t(n,r)})()}),D=!0,{ok:!0,requestPlugins:S,runOnEndCallbacks:O,scheduleOnDisposeCallbacks:()=>{for(let e of h)setTimeout(()=>e(),0)}}};function V(){let e=new Map,t=0;return{clear(){e.clear()},load(t){return e.get(t)},store(n){if(n===void 0)return-1;let r=t++;return e.set(r,n),r}}}function H(e,t,n){let r,i=!1;return()=>{if(i)return r;i=!0;try{let i=(e.stack+``).split(`
`);i.splice(1,1);let a=W(t,i,n);if(a)return r={text:e.message,location:a}}catch{}}}function U(e,t,n,r,i){let a=`Internal error`,o=null;try{a=(e&&e.message||e)+``}catch{}try{o=W(t,(e.stack+``).split(`
`),``)}catch{}return{id:``,pluginName:i,text:a,location:o,notes:r?[r]:[],detail:n?n.store(e):-1}}function W(e,t,n){let r=`    at `;if(e.readFileSync&&!t[0].startsWith(r)&&t[1].startsWith(r))for(let i=1;i<t.length;i++){let o=t[i];if(o.startsWith(r))for(o=o.slice(7);;){let r=/^(?:new |async )?\S+ \((.*)\)$/.exec(o);if(r)o=r[1];else if(r=/^eval at \S+ \((.*)\)(?:, \S+:\d+:\d+)?$/.exec(o))o=r[1];else{if(r=/^(\S+):(\d+):(\d+)$/.exec(o)){let i;try{i=e.readFileSync(r[1],`utf8`)}catch{break}let o=i.split(/\r\n|\r|\n|\u2028|\u2029/)[r[2]-1]||``,s=r[3]-1,c=o.slice(s,s+n.length)===n?n.length:0;return{file:r[1],namespace:`file`,line:+r[2],column:a(o.slice(0,s)).length,length:a(o.slice(s,s+c)).length,lineText:o+`
`+t.slice(1).join(`
`),suggestion:``}}break}}}return null}function G(e,t,n){e+=t.length<1?``:` with ${t.length} error${t.length<2?``:`s`}:`+t.slice(0,6).map((e,t)=>{if(t===5)return`
...`;if(!e.location)return`
error: ${e.text}`;let{file:n,line:r,column:i}=e.location;return`
${n}:${r}:${i}: ERROR: ${e.pluginName?`[plugin: ${e.pluginName}] `:``}${e.text}`}).join(``);let r=Error(e);for(let[e,i]of[[`errors`,t],[`warnings`,n]])Object.defineProperty(r,e,{configurable:!0,enumerable:!0,get:()=>i,set:t=>Object.defineProperty(r,e,{configurable:!0,enumerable:!0,value:t})});return r}function K(e,t){for(let n of e)n.detail=t.load(n.detail);return e}function q(e,t,n){if(e==null)return null;let r={},i=P(e,r,`file`,y),a=P(e,r,`namespace`,y),o=P(e,r,`line`,x),s=P(e,r,`column`,x),c=P(e,r,`length`,x),l=P(e,r,`lineText`,y),u=P(e,r,`suggestion`,y);if(F(e,r,t),l){let e=l.slice(0,(s&&s>0?s:0)+(c&&c>0?c:0)+(n&&n>0?n:80));!/[\x7F-\uFFFF]/.test(e)&&!/\n/.test(l)&&(l=e)}return{file:i||``,namespace:a||``,line:o||0,column:s||0,length:c||0,lineText:l||``,suggestion:u||``}}function J(e,t,n,r,i){let a=[],o=0;for(let s of e){let e={},c=P(s,e,`id`,y),l=P(s,e,`pluginName`,y),u=P(s,e,`text`,y),d=P(s,e,`location`,k),f=P(s,e,`notes`,w),p=P(s,e,`detail`,_),m=`in element ${o} of "${t}"`;F(s,e,m);let h=[];if(f)for(let e of f){let t={},n=P(e,t,`text`,y),r=P(e,t,`location`,k);F(e,t,m),h.push({text:n||``,location:q(r,m,i)})}a.push({id:c||``,pluginName:l||r,text:u||``,location:q(d,m,i),notes:h,detail:n?n.store(p):-1}),o++}return a}function Y(e,t){let n=[];for(let r of e){if(typeof r!=`string`)throw Error(`${p(t)} must be an array of strings`);n.push(r)}return n}function X(e,t){let n=Object.create(null);for(let r in e){let i=e[r];if(typeof i!=`string`)throw Error(`key ${p(r)} in object ${p(t)} must be a string`);n[r]=i}return n}function ne({path:e,contents:t,hash:n}){let r=null;return{path:e,contents:t,hash:n,get text(){let e=this.contents;return(r===null||e!==t)&&(t=e,r=o(e)),r}}}function Z(e){let t=e.source;return e.flags&&(t=`(?${e.flags})${t}`),t}function re(e){let t;try{t=o(e)}catch{return f(e)}return JSON.parse(t)}var ie=`0.28.2`,ae=e=>$().build(e),oe=e=>$().context(e),se=(e,t)=>$().transform(e,t),ce=(e,t)=>$().formatMessages(e,t),le=(e,t)=>$().analyzeMetafile(e,t),ue=()=>{throw Error(`The "buildSync" API only works in node`)},de=()=>{throw Error(`The "transformSync" API only works in node`)},et=()=>{throw Error(`The "formatMessagesSync" API only works in node`)},tt=()=>{throw Error(`The "analyzeMetafileSync" API only works in node`)},nt=()=>(rt&&rt(),Promise.resolve()),Q,rt,it,$=()=>{if(it)return it;throw Error(Q?`You need to wait for the promise returned from "initialize" to be resolved before calling this`:`You need to call "initialize" before calling this`)},at=e=>{e=function(e){let t=Object.create(null),n=P(e,t,`wasmURL`,N),r=P(e,t,`wasmModule`,O),i=P(e,t,`worker`,v);return F(e,t,`in initialize() call`),{wasmURL:n,wasmModule:r,worker:i}}(e||{});let t=e.wasmURL,n=e.wasmModule,r=e.worker!==!1;if(!t&&!n)throw Error(`Must provide either the "wasmURL" option or the "wasmModule" option`);if(Q)throw Error(`Cannot call "initialize" more than once`);return(Q=ot(t||``,n,r)).catch(()=>{Q=void 0}),Q},ot=async(e,t,s)=>{let l,u,d=new Promise(e=>u=e);if(s){let e=new Blob([`onmessage=((postMessage) => {
      // Copyright 2018 The Go Authors. All rights reserved.
      // Use of this source code is governed by a BSD-style
      // license that can be found in the LICENSE file.
      let onmessage;
      let globalThis = {};
      for (let o = self; o; o = Object.getPrototypeOf(o))
        for (let k of Object.getOwnPropertyNames(o))
          if (!(k in globalThis))
            Object.defineProperty(globalThis, k, { get: () => self[k] });
      "use strict";
      (() => {
        const enosys = () => {
          const err = new Error("not implemented");
          err.code = "ENOSYS";
          return err;
        };
        if (!globalThis.fs) {
          let outputBuf = "";
          globalThis.fs = {
            constants: { O_WRONLY: -1, O_RDWR: -1, O_CREAT: -1, O_TRUNC: -1, O_APPEND: -1, O_EXCL: -1, O_DIRECTORY: -1 },
            // unused
            writeSync(fd, buf) {
              outputBuf += decoder.decode(buf);
              const nl = outputBuf.lastIndexOf("\\n");
              if (nl != -1) {
                console.log(outputBuf.substring(0, nl));
                outputBuf = outputBuf.substring(nl + 1);
              }
              return buf.length;
            },
            write(fd, buf, offset, length, position, callback) {
              if (offset !== 0 || length !== buf.length || position !== null) {
                callback(enosys());
                return;
              }
              const n = this.writeSync(fd, buf);
              callback(null, n);
            },
            chmod(path, mode, callback) {
              callback(enosys());
            },
            chown(path, uid, gid, callback) {
              callback(enosys());
            },
            close(fd, callback) {
              callback(enosys());
            },
            fchmod(fd, mode, callback) {
              callback(enosys());
            },
            fchown(fd, uid, gid, callback) {
              callback(enosys());
            },
            fstat(fd, callback) {
              callback(enosys());
            },
            fsync(fd, callback) {
              callback(null);
            },
            ftruncate(fd, length, callback) {
              callback(enosys());
            },
            lchown(path, uid, gid, callback) {
              callback(enosys());
            },
            link(path, link, callback) {
              callback(enosys());
            },
            lstat(path, callback) {
              callback(enosys());
            },
            mkdir(path, perm, callback) {
              callback(enosys());
            },
            open(path, flags, mode, callback) {
              callback(enosys());
            },
            read(fd, buffer, offset, length, position, callback) {
              callback(enosys());
            },
            readdir(path, callback) {
              callback(enosys());
            },
            readlink(path, callback) {
              callback(enosys());
            },
            rename(from, to, callback) {
              callback(enosys());
            },
            rmdir(path, callback) {
              callback(enosys());
            },
            stat(path, callback) {
              callback(enosys());
            },
            symlink(path, link, callback) {
              callback(enosys());
            },
            truncate(path, length, callback) {
              callback(enosys());
            },
            unlink(path, callback) {
              callback(enosys());
            },
            utimes(path, atime, mtime, callback) {
              callback(enosys());
            }
          };
        }
        if (!globalThis.process) {
          globalThis.process = {
            getuid() {
              return -1;
            },
            getgid() {
              return -1;
            },
            geteuid() {
              return -1;
            },
            getegid() {
              return -1;
            },
            getgroups() {
              throw enosys();
            },
            pid: -1,
            ppid: -1,
            umask() {
              throw enosys();
            },
            cwd() {
              throw enosys();
            },
            chdir() {
              throw enosys();
            }
          };
        }
        if (!globalThis.path) {
          globalThis.path = {
            resolve(...pathSegments) {
              return pathSegments.join("/");
            }
          };
        }
        if (!globalThis.crypto) {
          throw new Error("globalThis.crypto is not available, polyfill required (crypto.getRandomValues only)");
        }
        if (!globalThis.performance) {
          throw new Error("globalThis.performance is not available, polyfill required (performance.now only)");
        }
        if (!globalThis.TextEncoder) {
          throw new Error("globalThis.TextEncoder is not available, polyfill required");
        }
        if (!globalThis.TextDecoder) {
          throw new Error("globalThis.TextDecoder is not available, polyfill required");
        }
        const encoder = new TextEncoder("utf-8");
        const decoder = new TextDecoder("utf-8");
        globalThis.Go = class {
          constructor() {
            this.argv = ["js"];
            this.env = {};
            this.exit = (code) => {
              if (code !== 0) {
                console.warn("exit code:", code);
              }
            };
            this._exitPromise = new Promise((resolve) => {
              this._resolveExitPromise = resolve;
            });
            this._pendingEvent = null;
            this._scheduledTimeouts = /* @__PURE__ */ new Map();
            this._nextCallbackTimeoutID = 1;
            const setInt64 = (addr, v) => {
              this.mem.setUint32(addr + 0, v, true);
              this.mem.setUint32(addr + 4, Math.floor(v / 4294967296), true);
            };
            const setInt32 = (addr, v) => {
              this.mem.setUint32(addr + 0, v, true);
            };
            const getInt64 = (addr) => {
              const low = this.mem.getUint32(addr + 0, true);
              const high = this.mem.getInt32(addr + 4, true);
              return low + high * 4294967296;
            };
            const loadValue = (addr) => {
              const f = this.mem.getFloat64(addr, true);
              if (f === 0) {
                return void 0;
              }
              if (!isNaN(f)) {
                return f;
              }
              const id = this.mem.getUint32(addr, true);
              return this._values[id];
            };
            const storeValue = (addr, v) => {
              const nanHead = 2146959360;
              if (typeof v === "number" && v !== 0) {
                if (isNaN(v)) {
                  this.mem.setUint32(addr + 4, nanHead, true);
                  this.mem.setUint32(addr, 0, true);
                  return;
                }
                this.mem.setFloat64(addr, v, true);
                return;
              }
              if (v === void 0) {
                this.mem.setFloat64(addr, 0, true);
                return;
              }
              let id = this._ids.get(v);
              if (id === void 0) {
                id = this._idPool.pop();
                if (id === void 0) {
                  id = this._values.length;
                }
                this._values[id] = v;
                this._goRefCounts[id] = 0;
                this._ids.set(v, id);
              }
              this._goRefCounts[id]++;
              let typeFlag = 0;
              switch (typeof v) {
                case "object":
                  if (v !== null) {
                    typeFlag = 1;
                  }
                  break;
                case "string":
                  typeFlag = 2;
                  break;
                case "symbol":
                  typeFlag = 3;
                  break;
                case "function":
                  typeFlag = 4;
                  break;
              }
              this.mem.setUint32(addr + 4, nanHead | typeFlag, true);
              this.mem.setUint32(addr, id, true);
            };
            const loadSlice = (addr) => {
              const array = getInt64(addr + 0);
              const len = getInt64(addr + 8);
              return new Uint8Array(this._inst.exports.mem.buffer, array, len);
            };
            const loadSliceOfValues = (addr) => {
              const array = getInt64(addr + 0);
              const len = getInt64(addr + 8);
              const a = new Array(len);
              for (let i = 0; i < len; i++) {
                a[i] = loadValue(array + i * 8);
              }
              return a;
            };
            const loadString = (addr) => {
              const saddr = getInt64(addr + 0);
              const len = getInt64(addr + 8);
              return decoder.decode(new DataView(this._inst.exports.mem.buffer, saddr, len));
            };
            const testCallExport = (a, b) => {
              this._inst.exports.testExport0();
              return this._inst.exports.testExport(a, b);
            };
            const timeOrigin = Date.now() - performance.now();
            this.importObject = {
              _gotest: {
                add: (a, b) => a + b,
                callExport: testCallExport
              },
              gojs: {
                // Go's SP does not change as long as no Go code is running. Some operations (e.g. calls, getters and setters)
                // may synchronously trigger a Go event handler. This makes Go code get executed in the middle of the imported
                // function. A goroutine can switch to a new stack if the current stack is too small (see morestack function).
                // This changes the SP, thus we have to update the SP used by the imported function.
                // func wasmExit(code int32)
                "runtime.wasmExit": (sp) => {
                  sp >>>= 0;
                  const code = this.mem.getInt32(sp + 8, true);
                  this.exited = true;
                  delete this._inst;
                  delete this._values;
                  delete this._goRefCounts;
                  delete this._ids;
                  delete this._idPool;
                  this.exit(code);
                },
                // func wasmWrite(fd uintptr, p unsafe.Pointer, n int32)
                "runtime.wasmWrite": (sp) => {
                  sp >>>= 0;
                  const fd = getInt64(sp + 8);
                  const p = getInt64(sp + 16);
                  const n = this.mem.getInt32(sp + 24, true);
                  globalThis.fs.writeSync(fd, new Uint8Array(this._inst.exports.mem.buffer, p, n));
                },
                // func resetMemoryDataView()
                "runtime.resetMemoryDataView": (sp) => {
                  sp >>>= 0;
                  this.mem = new DataView(this._inst.exports.mem.buffer);
                },
                // func nanotime1() int64
                "runtime.nanotime1": (sp) => {
                  sp >>>= 0;
                  setInt64(sp + 8, (timeOrigin + performance.now()) * 1e6);
                },
                // func walltime() (sec int64, nsec int32)
                "runtime.walltime": (sp) => {
                  sp >>>= 0;
                  const msec = (/* @__PURE__ */ new Date()).getTime();
                  setInt64(sp + 8, msec / 1e3);
                  this.mem.setInt32(sp + 16, msec % 1e3 * 1e6, true);
                },
                // func scheduleTimeoutEvent(delay int64) int32
                "runtime.scheduleTimeoutEvent": (sp) => {
                  sp >>>= 0;
                  const id = this._nextCallbackTimeoutID;
                  this._nextCallbackTimeoutID++;
                  this._scheduledTimeouts.set(id, setTimeout(
                    () => {
                      this._resume();
                      while (this._scheduledTimeouts.has(id)) {
                        console.warn("scheduleTimeoutEvent: missed timeout event");
                        this._resume();
                      }
                    },
                    getInt64(sp + 8)
                  ));
                  this.mem.setInt32(sp + 16, id, true);
                },
                // func clearTimeoutEvent(id int32)
                "runtime.clearTimeoutEvent": (sp) => {
                  sp >>>= 0;
                  const id = this.mem.getInt32(sp + 8, true);
                  clearTimeout(this._scheduledTimeouts.get(id));
                  this._scheduledTimeouts.delete(id);
                },
                // func getRandomData(r []byte)
                "runtime.getRandomData": (sp) => {
                  sp >>>= 0;
                  crypto.getRandomValues(loadSlice(sp + 8));
                },
                // func finalizeRef(v ref)
                "syscall/js.finalizeRef": (sp) => {
                  sp >>>= 0;
                  const id = this.mem.getUint32(sp + 8, true);
                  this._goRefCounts[id]--;
                  if (this._goRefCounts[id] === 0) {
                    const v = this._values[id];
                    this._values[id] = null;
                    this._ids.delete(v);
                    this._idPool.push(id);
                  }
                },
                // func stringVal(value string) ref
                "syscall/js.stringVal": (sp) => {
                  sp >>>= 0;
                  storeValue(sp + 24, loadString(sp + 8));
                },
                // func valueGet(v ref, p string) ref
                "syscall/js.valueGet": (sp) => {
                  sp >>>= 0;
                  const result = Reflect.get(loadValue(sp + 8), loadString(sp + 16));
                  sp = this._inst.exports.getsp() >>> 0;
                  storeValue(sp + 32, result);
                },
                // func valueSet(v ref, p string, x ref)
                "syscall/js.valueSet": (sp) => {
                  sp >>>= 0;
                  Reflect.set(loadValue(sp + 8), loadString(sp + 16), loadValue(sp + 32));
                },
                // func valueDelete(v ref, p string)
                "syscall/js.valueDelete": (sp) => {
                  sp >>>= 0;
                  Reflect.deleteProperty(loadValue(sp + 8), loadString(sp + 16));
                },
                // func valueIndex(v ref, i int) ref
                "syscall/js.valueIndex": (sp) => {
                  sp >>>= 0;
                  storeValue(sp + 24, Reflect.get(loadValue(sp + 8), getInt64(sp + 16)));
                },
                // valueSetIndex(v ref, i int, x ref)
                "syscall/js.valueSetIndex": (sp) => {
                  sp >>>= 0;
                  Reflect.set(loadValue(sp + 8), getInt64(sp + 16), loadValue(sp + 24));
                },
                // func valueCall(v ref, m string, args []ref) (ref, bool)
                "syscall/js.valueCall": (sp) => {
                  sp >>>= 0;
                  try {
                    const v = loadValue(sp + 8);
                    const m = Reflect.get(v, loadString(sp + 16));
                    const args = loadSliceOfValues(sp + 32);
                    const result = Reflect.apply(m, v, args);
                    sp = this._inst.exports.getsp() >>> 0;
                    storeValue(sp + 56, result);
                    this.mem.setUint8(sp + 64, 1);
                  } catch (err) {
                    sp = this._inst.exports.getsp() >>> 0;
                    storeValue(sp + 56, err);
                    this.mem.setUint8(sp + 64, 0);
                  }
                },
                // func valueInvoke(v ref, args []ref) (ref, bool)
                "syscall/js.valueInvoke": (sp) => {
                  sp >>>= 0;
                  try {
                    const v = loadValue(sp + 8);
                    const args = loadSliceOfValues(sp + 16);
                    const result = Reflect.apply(v, void 0, args);
                    sp = this._inst.exports.getsp() >>> 0;
                    storeValue(sp + 40, result);
                    this.mem.setUint8(sp + 48, 1);
                  } catch (err) {
                    sp = this._inst.exports.getsp() >>> 0;
                    storeValue(sp + 40, err);
                    this.mem.setUint8(sp + 48, 0);
                  }
                },
                // func valueNew(v ref, args []ref) (ref, bool)
                "syscall/js.valueNew": (sp) => {
                  sp >>>= 0;
                  try {
                    const v = loadValue(sp + 8);
                    const args = loadSliceOfValues(sp + 16);
                    const result = Reflect.construct(v, args);
                    sp = this._inst.exports.getsp() >>> 0;
                    storeValue(sp + 40, result);
                    this.mem.setUint8(sp + 48, 1);
                  } catch (err) {
                    sp = this._inst.exports.getsp() >>> 0;
                    storeValue(sp + 40, err);
                    this.mem.setUint8(sp + 48, 0);
                  }
                },
                // func valueLength(v ref) int
                "syscall/js.valueLength": (sp) => {
                  sp >>>= 0;
                  setInt64(sp + 16, parseInt(loadValue(sp + 8).length));
                },
                // valuePrepareString(v ref) (ref, int)
                "syscall/js.valuePrepareString": (sp) => {
                  sp >>>= 0;
                  const str = encoder.encode(String(loadValue(sp + 8)));
                  storeValue(sp + 16, str);
                  setInt64(sp + 24, str.length);
                },
                // valueLoadString(v ref, b []byte)
                "syscall/js.valueLoadString": (sp) => {
                  sp >>>= 0;
                  const str = loadValue(sp + 8);
                  loadSlice(sp + 16).set(str);
                },
                // func valueInstanceOf(v ref, t ref) bool
                "syscall/js.valueInstanceOf": (sp) => {
                  sp >>>= 0;
                  this.mem.setUint8(sp + 24, loadValue(sp + 8) instanceof loadValue(sp + 16) ? 1 : 0);
                },
                // func copyBytesToGo(dst []byte, src ref) (int, bool)
                "syscall/js.copyBytesToGo": (sp) => {
                  sp >>>= 0;
                  const dst = loadSlice(sp + 8);
                  const src = loadValue(sp + 32);
                  if (!(src instanceof Uint8Array || src instanceof Uint8ClampedArray)) {
                    this.mem.setUint8(sp + 48, 0);
                    return;
                  }
                  const toCopy = src.subarray(0, dst.length);
                  dst.set(toCopy);
                  setInt64(sp + 40, toCopy.length);
                  this.mem.setUint8(sp + 48, 1);
                },
                // func copyBytesToJS(dst ref, src []byte) (int, bool)
                "syscall/js.copyBytesToJS": (sp) => {
                  sp >>>= 0;
                  const dst = loadValue(sp + 8);
                  const src = loadSlice(sp + 16);
                  if (!(dst instanceof Uint8Array || dst instanceof Uint8ClampedArray)) {
                    this.mem.setUint8(sp + 48, 0);
                    return;
                  }
                  const toCopy = src.subarray(0, dst.length);
                  dst.set(toCopy);
                  setInt64(sp + 40, toCopy.length);
                  this.mem.setUint8(sp + 48, 1);
                },
                "debug": (value) => {
                  console.log(value);
                }
              }
            };
          }
          async run(instance) {
            if (!(instance instanceof WebAssembly.Instance)) {
              throw new Error("Go.run: WebAssembly.Instance expected");
            }
            this._inst = instance;
            this.mem = new DataView(this._inst.exports.mem.buffer);
            this._values = [
              // JS values that Go currently has references to, indexed by reference id
              NaN,
              0,
              null,
              true,
              false,
              globalThis,
              this
            ];
            this._goRefCounts = new Array(this._values.length).fill(Infinity);
            this._ids = /* @__PURE__ */ new Map([
              // mapping from JS values to reference ids
              [0, 1],
              [null, 2],
              [true, 3],
              [false, 4],
              [globalThis, 5],
              [this, 6]
            ]);
            this._idPool = [];
            this.exited = false;
            let offset = 4096;
            const strPtr = (str) => {
              const ptr = offset;
              const bytes = encoder.encode(str + "\\0");
              new Uint8Array(this.mem.buffer, offset, bytes.length).set(bytes);
              offset += bytes.length;
              if (offset % 8 !== 0) {
                offset += 8 - offset % 8;
              }
              return ptr;
            };
            const argc = this.argv.length;
            const argvPtrs = [];
            this.argv.forEach((arg) => {
              argvPtrs.push(strPtr(arg));
            });
            argvPtrs.push(0);
            const keys = Object.keys(this.env).sort();
            keys.forEach((key) => {
              argvPtrs.push(strPtr(\`\${key}=\${this.env[key]}\`));
            });
            argvPtrs.push(0);
            const argv = offset;
            argvPtrs.forEach((ptr) => {
              this.mem.setUint32(offset, ptr, true);
              this.mem.setUint32(offset + 4, 0, true);
              offset += 8;
            });
            const wasmMinDataAddr = 4096 + 8192;
            if (offset >= wasmMinDataAddr) {
              throw new Error("total length of command line and environment variables exceeds limit");
            }
            this._inst.exports.run(argc, argv);
            if (this.exited) {
              this._resolveExitPromise();
            }
            await this._exitPromise;
          }
          _resume() {
            if (this.exited) {
              throw new Error("Go program has already exited");
            }
            this._inst.exports.resume();
            if (this.exited) {
              this._resolveExitPromise();
            }
          }
          _makeFuncWrapper(id) {
            const go = this;
            return function() {
              const event = { id, this: this, args: arguments };
              go._pendingEvent = event;
              go._resume();
              return event.result;
            };
          }
        };
      })();
      onmessage = ({ data: wasm }) => {
        let decoder = new TextDecoder();
        let fs = globalThis.fs;
        let stderr = "";
        fs.writeSync = (fd, buffer) => {
          if (fd === 1) {
            postMessage(buffer);
          } else if (fd === 2) {
            stderr += decoder.decode(buffer);
            let parts = stderr.split("\\n");
            if (parts.length > 1) console.log(parts.slice(0, -1).join("\\n"));
            stderr = parts[parts.length - 1];
          } else {
            throw new Error("Bad write");
          }
          return buffer.length;
        };
        let stdin = [];
        let resumeStdin;
        let stdinPos = 0;
        onmessage = ({ data }) => {
          if (data.length > 0) {
            stdin.push(data);
            if (resumeStdin) resumeStdin();
          }
          return go;
        };
        fs.read = (fd, buffer, offset, length, position, callback) => {
          if (fd !== 0 || offset !== 0 || length !== buffer.length || position !== null) {
            throw new Error("Bad read");
          }
          if (stdin.length === 0) {
            resumeStdin = () => fs.read(fd, buffer, offset, length, position, callback);
            return;
          }
          let first = stdin[0];
          let count = Math.max(0, Math.min(length, first.length - stdinPos));
          buffer.set(first.subarray(stdinPos, stdinPos + count), offset);
          stdinPos += count;
          if (stdinPos === first.length) {
            stdin.shift();
            stdinPos = 0;
          }
          callback(null, count);
        };
        let go = new globalThis.Go();
        go.argv = ["", \`--service=\${"0.28.2"}\`];
        tryToInstantiateModule(wasm, go).then(
          (instance) => {
            postMessage(null);
            go.run(instance);
          },
          (error) => {
            postMessage(error);
          }
        );
        return go;
      };
      async function tryToInstantiateModule(wasm, go) {
        if (wasm instanceof WebAssembly.Module) {
          return WebAssembly.instantiate(wasm, go.importObject);
        }
        const res = await fetch(wasm);
        if (!res.ok) throw new Error(\`Failed to download \${JSON.stringify(wasm)}\`);
        if ("instantiateStreaming" in WebAssembly && /^application\\/wasm($|;)/i.test(res.headers.get("Content-Type") || "")) {
          const result2 = await WebAssembly.instantiateStreaming(res, go.importObject);
          return result2.instance;
        }
        const bytes = await res.arrayBuffer();
        const result = await WebAssembly.instantiate(bytes, go.importObject);
        return result.instance;
      }
      return (m) => onmessage(m);
    })(postMessage)`],{type:`text/javascript`});l=new Worker(URL.createObjectURL(e))}else{let e=(e=>{let t,n={};for(let e=self;e;e=Object.getPrototypeOf(e))for(let t of Object.getOwnPropertyNames(e))t in n||Object.defineProperty(n,t,{get:()=>self[t]});{let e=()=>{let e=Error(`not implemented`);return e.code=`ENOSYS`,e};if(!n.fs){let t=``;n.fs={constants:{O_WRONLY:-1,O_RDWR:-1,O_CREAT:-1,O_TRUNC:-1,O_APPEND:-1,O_EXCL:-1,O_DIRECTORY:-1},writeSync(e,n){t+=r.decode(n);let i=t.lastIndexOf(`
`);return i!=-1&&(console.log(t.substring(0,i)),t=t.substring(i+1)),n.length},write(t,n,r,i,a,o){r!==0||i!==n.length||a!==null?o(e()):o(null,this.writeSync(t,n))},chmod(t,n,r){r(e())},chown(t,n,r,i){i(e())},close(t,n){n(e())},fchmod(t,n,r){r(e())},fchown(t,n,r,i){i(e())},fstat(t,n){n(e())},fsync(e,t){t(null)},ftruncate(t,n,r){r(e())},lchown(t,n,r,i){i(e())},link(t,n,r){r(e())},lstat(t,n){n(e())},mkdir(t,n,r){r(e())},open(t,n,r,i){i(e())},read(t,n,r,i,a,o){o(e())},readdir(t,n){n(e())},readlink(t,n){n(e())},rename(t,n,r){r(e())},rmdir(t,n){n(e())},stat(t,n){n(e())},symlink(t,n,r){r(e())},truncate(t,n,r){r(e())},unlink(t,n){n(e())},utimes(t,n,r,i){i(e())}}}if(n.process||={getuid(){return-1},getgid(){return-1},geteuid(){return-1},getegid(){return-1},getgroups(){throw e()},pid:-1,ppid:-1,umask(){throw e()},cwd(){throw e()},chdir(){throw e()}},n.path||={resolve(...e){return e.join(`/`)}},!n.crypto)throw Error(`globalThis.crypto is not available, polyfill required (crypto.getRandomValues only)`);if(!n.performance)throw Error(`globalThis.performance is not available, polyfill required (performance.now only)`);if(!n.TextEncoder)throw Error(`globalThis.TextEncoder is not available, polyfill required`);if(!n.TextDecoder)throw Error(`globalThis.TextDecoder is not available, polyfill required`);let t=new TextEncoder(`utf-8`),r=new TextDecoder(`utf-8`);n.Go=class{constructor(){this.argv=[`js`],this.env={},this.exit=e=>{e!==0&&console.warn(`exit code:`,e)},this._exitPromise=new Promise(e=>{this._resolveExitPromise=e}),this._pendingEvent=null,this._scheduledTimeouts=new Map,this._nextCallbackTimeoutID=1;let e=(e,t)=>{this.mem.setUint32(e+0,t,!0),this.mem.setUint32(e+4,Math.floor(t/4294967296),!0)},i=e=>this.mem.getUint32(e+0,!0)+this.mem.getInt32(e+4,!0)*4294967296,a=e=>{let t=this.mem.getFloat64(e,!0);if(t===0)return;if(!isNaN(t))return t;let n=this.mem.getUint32(e,!0);return this._values[n]},o=(e,t)=>{let n=0x7ff80000;if(typeof t==`number`&&t!==0){if(isNaN(t)){this.mem.setUint32(e+4,n,!0),this.mem.setUint32(e,0,!0);return}this.mem.setFloat64(e,t,!0);return}if(t===void 0){this.mem.setFloat64(e,0,!0);return}let r=this._ids.get(t);r===void 0&&((r=this._idPool.pop())===void 0&&(r=this._values.length),this._values[r]=t,this._goRefCounts[r]=0,this._ids.set(t,r)),this._goRefCounts[r]++;let i=0;switch(typeof t){case`object`:t!==null&&(i=1);break;case`string`:i=2;break;case`symbol`:i=3;break;case`function`:i=4}this.mem.setUint32(e+4,n|i,!0),this.mem.setUint32(e,r,!0)},s=e=>{let t=i(e+0),n=i(e+8);return new Uint8Array(this._inst.exports.mem.buffer,t,n)},c=e=>{let t=i(e+0),n=i(e+8),r=Array(n);for(let e=0;e<n;e++)r[e]=a(t+e*8);return r},l=e=>{let t=i(e+0),n=i(e+8);return r.decode(new DataView(this._inst.exports.mem.buffer,t,n))},u=(e,t)=>(this._inst.exports.testExport0(),this._inst.exports.testExport(e,t)),d=Date.now()-performance.now();this.importObject={_gotest:{add:(e,t)=>e+t,callExport:u},gojs:{"runtime.wasmExit":e=>{e>>>=0;let t=this.mem.getInt32(e+8,!0);this.exited=!0,delete this._inst,delete this._values,delete this._goRefCounts,delete this._ids,delete this._idPool,this.exit(t)},"runtime.wasmWrite":e=>{e>>>=0;let t=i(e+8),r=i(e+16),a=this.mem.getInt32(e+24,!0);n.fs.writeSync(t,new Uint8Array(this._inst.exports.mem.buffer,r,a))},"runtime.resetMemoryDataView":e=>{e>>>=0,this.mem=new DataView(this._inst.exports.mem.buffer)},"runtime.nanotime1":t=>{t>>>=0,e(t+8,(d+performance.now())*1e6)},"runtime.walltime":t=>{t>>>=0;let n=new Date().getTime();e(t+8,n/1e3),this.mem.setInt32(t+16,n%1e3*1e6,!0)},"runtime.scheduleTimeoutEvent":e=>{e>>>=0;let t=this._nextCallbackTimeoutID;this._nextCallbackTimeoutID++,this._scheduledTimeouts.set(t,setTimeout(()=>{for(this._resume();this._scheduledTimeouts.has(t);)console.warn(`scheduleTimeoutEvent: missed timeout event`),this._resume()},i(e+8))),this.mem.setInt32(e+16,t,!0)},"runtime.clearTimeoutEvent":e=>{e>>>=0;let t=this.mem.getInt32(e+8,!0);clearTimeout(this._scheduledTimeouts.get(t)),this._scheduledTimeouts.delete(t)},"runtime.getRandomData":e=>{e>>>=0,crypto.getRandomValues(s(e+8))},"syscall/js.finalizeRef":e=>{e>>>=0;let t=this.mem.getUint32(e+8,!0);if(this._goRefCounts[t]--,this._goRefCounts[t]===0){let e=this._values[t];this._values[t]=null,this._ids.delete(e),this._idPool.push(t)}},"syscall/js.stringVal":e=>{e>>>=0,o(e+24,l(e+8))},"syscall/js.valueGet":e=>{e>>>=0;let t=Reflect.get(a(e+8),l(e+16));e=this._inst.exports.getsp()>>>0,o(e+32,t)},"syscall/js.valueSet":e=>{e>>>=0,Reflect.set(a(e+8),l(e+16),a(e+32))},"syscall/js.valueDelete":e=>{e>>>=0,Reflect.deleteProperty(a(e+8),l(e+16))},"syscall/js.valueIndex":e=>{e>>>=0,o(e+24,Reflect.get(a(e+8),i(e+16)))},"syscall/js.valueSetIndex":e=>{e>>>=0,Reflect.set(a(e+8),i(e+16),a(e+24))},"syscall/js.valueCall":e=>{e>>>=0;try{let t=a(e+8),n=Reflect.get(t,l(e+16)),r=c(e+32),i=Reflect.apply(n,t,r);e=this._inst.exports.getsp()>>>0,o(e+56,i),this.mem.setUint8(e+64,1)}catch(t){e=this._inst.exports.getsp()>>>0,o(e+56,t),this.mem.setUint8(e+64,0)}},"syscall/js.valueInvoke":e=>{e>>>=0;try{let t=a(e+8),n=c(e+16),r=Reflect.apply(t,void 0,n);e=this._inst.exports.getsp()>>>0,o(e+40,r),this.mem.setUint8(e+48,1)}catch(t){e=this._inst.exports.getsp()>>>0,o(e+40,t),this.mem.setUint8(e+48,0)}},"syscall/js.valueNew":e=>{e>>>=0;try{let t=a(e+8),n=c(e+16),r=Reflect.construct(t,n);e=this._inst.exports.getsp()>>>0,o(e+40,r),this.mem.setUint8(e+48,1)}catch(t){e=this._inst.exports.getsp()>>>0,o(e+40,t),this.mem.setUint8(e+48,0)}},"syscall/js.valueLength":t=>{t>>>=0,e(t+16,parseInt(a(t+8).length))},"syscall/js.valuePrepareString":n=>{n>>>=0;let r=t.encode(String(a(n+8)));o(n+16,r),e(n+24,r.length)},"syscall/js.valueLoadString":e=>{e>>>=0;let t=a(e+8);s(e+16).set(t)},"syscall/js.valueInstanceOf":e=>{e>>>=0,this.mem.setUint8(e+24,+(a(e+8)instanceof a(e+16)))},"syscall/js.copyBytesToGo":t=>{t>>>=0;let n=s(t+8),r=a(t+32);if(!(r instanceof Uint8Array||r instanceof Uint8ClampedArray)){this.mem.setUint8(t+48,0);return}let i=r.subarray(0,n.length);n.set(i),e(t+40,i.length),this.mem.setUint8(t+48,1)},"syscall/js.copyBytesToJS":t=>{t>>>=0;let n=a(t+8),r=s(t+16);if(!(n instanceof Uint8Array||n instanceof Uint8ClampedArray)){this.mem.setUint8(t+48,0);return}let i=r.subarray(0,n.length);n.set(i),e(t+40,i.length),this.mem.setUint8(t+48,1)},debug:e=>{console.log(e)}}}}async run(e){if(!(e instanceof WebAssembly.Instance))throw Error(`Go.run: WebAssembly.Instance expected`);this._inst=e,this.mem=new DataView(this._inst.exports.mem.buffer),this._values=[NaN,0,null,!0,!1,n,this],this._goRefCounts=Array(this._values.length).fill(1/0),this._ids=new Map([[0,1],[null,2],[!0,3],[!1,4],[n,5],[this,6]]),this._idPool=[],this.exited=!1;let r=4096,i=e=>{let n=r,i=t.encode(e+`\0`);return new Uint8Array(this.mem.buffer,r,i.length).set(i),(r+=i.length)%8!=0&&(r+=8-r%8),n},a=this.argv.length,o=[];this.argv.forEach(e=>{o.push(i(e))}),o.push(0),Object.keys(this.env).sort().forEach(e=>{o.push(i(`${e}=${this.env[e]}`))}),o.push(0);let s=r;if(o.forEach(e=>{this.mem.setUint32(r,e,!0),this.mem.setUint32(r+4,0,!0),r+=8}),r>=12288)throw Error(`total length of command line and environment variables exceeds limit`);this._inst.exports.run(a,s),this.exited&&this._resolveExitPromise(),await this._exitPromise}_resume(){if(this.exited)throw Error(`Go program has already exited`);this._inst.exports.resume(),this.exited&&this._resolveExitPromise()}_makeFuncWrapper(e){let t=this;return function(){let n={id:e,this:this,args:arguments};return t._pendingEvent=n,t._resume(),n.result}}}}t=({data:i})=>{let a=new TextDecoder,o=n.fs,s=``;o.writeSync=(t,n)=>{if(t===1)e(n);else if(t===2){s+=a.decode(n);let e=s.split(`
`);e.length>1&&console.log(e.slice(0,-1).join(`
`)),s=e[e.length-1]}else throw Error(`Bad write`);return n.length};let c=[],l,u=0;t=({data:e})=>(e.length>0&&(c.push(e),l&&l()),d),o.read=(e,t,n,r,i,a)=>{if(e!==0||n!==0||r!==t.length||i!==null)throw Error(`Bad read`);if(c.length===0){l=()=>o.read(e,t,n,r,i,a);return}let s=c[0],d=Math.max(0,Math.min(r,s.length-u));t.set(s.subarray(u,u+d),n),(u+=d)===s.length&&(c.shift(),u=0),a(null,d)};let d=new n.Go;return d.argv=[``,`--service=0.28.2`],r(i,d).then(t=>{e(null),d.run(t)},t=>{e(t)}),d};async function r(e,t){if(e instanceof WebAssembly.Module)return WebAssembly.instantiate(e,t.importObject);let n=await fetch(e);if(!n.ok)throw Error(`Failed to download ${JSON.stringify(e)}`);if(`instantiateStreaming`in WebAssembly&&/^application\/wasm($|;)/i.test(n.headers.get(`Content-Type`)||``))return(await WebAssembly.instantiateStreaming(n,t.importObject)).instance;let r=await n.arrayBuffer();return(await WebAssembly.instantiate(r,t.importObject)).instance}return e=>t(e)})(e=>l.onmessage({data:e})),t;l={onmessage:null,postMessage:n=>setTimeout(()=>{try{t=e({data:n})}catch(e){u(e)}}),terminate(){if(t)for(let e of t._scheduledTimeouts.values())clearTimeout(e)}}}let f,_,b=new Promise((e,t)=>{f=e,_=t});l.onmessage=({data:e})=>{l.onmessage=({data:e})=>w(e),e?_(e):f()},l.postMessage(t||new URL(e,location.href).toString());let{readFromStdout:w,service:O}=function(e){let t={},n={didClose:!1,reason:``},s={},l=0,u=0,d=new Uint8Array(16384),f=0,_=e=>{let t=f+e.length;if(t>d.length){let e=new Uint8Array(t*2);e.set(d),d=e}d.set(e,f),f+=e.length;let n=0;for(;n+4<=f;){let e=c(d,n);if(n+4+e>f)break;n+=4,N(d.subarray(n,n+e)),n+=e}n>0&&(d.copyWithin(0,n,f),f-=n)},b=e=>{n.didClose=!0,e&&(n.reason=`: `+(e.message||e));let t=`The service was stopped`+n.reason;for(let e in s)s[e](t,null);s={}},w=(t,i,a)=>{if(n.didClose)return a(`The service is no longer running`+n.reason,null);let o=l++;s[o]=(e,n)=>{try{a(e,n)}finally{t&&t.unref()}},t&&t.ref(),e.writeToStdin(r({id:o,isRequest:!0,value:i}))},O=(t,i)=>{if(n.didClose)throw Error(`The service is no longer running`+n.reason);e.writeToStdin(r({id:t,isRequest:!1,value:i}))},k=async(n,r)=>{try{if(r.command===`ping`){O(n,{});return}if(typeof r.key==`number`){let e=t[r.key];if(!e)return;let i=e[r.command];if(i){await i(n,r);return}}throw Error(`Invalid command: `+r.command)}catch(t){let r=[U(t,e,null,void 0,``)];try{O(n,{errors:r})}catch{}}},A=!0,N=e=>{if(A){A=!1;let t=String.fromCharCode(...e);if(t!==`0.28.2`)throw Error(`Cannot start service: Host version "0.28.2" does not match binary version ${p(t)}`);return}let t=function(e){let t=()=>{switch(n.read8()){case 0:return null;case 1:return!!n.read8();case 2:return n.read32();case 3:return o(n.read());case 4:return n.read();case 5:{let e=n.read32(),r=[];for(let n=0;n<e;n++)r.push(t());return r}case 6:{let e=n.read32(),r={};for(let i=0;i<e;i++)r[o(n.read())]=t();return r}default:throw Error(`Invalid packet`)}},n=new i(e),r=n.read32(),a=!(r&1);r>>>=1;let s=t();if(n.ptr!==e.length)throw Error(`Invalid packet`);return{id:r,isRequest:a,value:s}}(e);if(t.isRequest)k(t.id,t.value);else{let e=s[t.id];delete s[t.id],t.value.error?e(t.value.error,{}):e(null,t.value)}};return{readFromStdout:_,afterClose:b,service:{buildOrContext:({callName:n,refs:r,options:i,isTTY:s,defaultWD:c,callback:l})=>{let d=0,f=u++,p={},h={ref(){++d===1&&r&&r.ref()},unref(){--d===0&&(delete t[f],r&&r.unref())}};t[f]=p,h.ref(),function(e,t,n,r,i,s,c,l,u,d,f){let p=V(),h=e===`context`,_=(e,t)=>{let r=[];try{I(r,l,{},u,m)}catch{}let a=U(e,s,p,void 0,t);n(i,{command:`error`,flags:r,error:a},()=>{a.detail=p.load(a.detail),f(G(h?`Context failed`:`Build failed`,[a],[]),null)})},b;if(typeof l==`object`){let e=l.plugins;if(e!==void 0){if(!Array.isArray(e))return _(Error(`"plugins" must be an array`),``);b=e}}if(b&&b.length>0){if(s.isSync)return _(Error(`Cannot use plugins in synchronous API calls`),``);B(t,n,r,i,s,c,l,b,p).then(e=>{if(!e.ok)return _(e.error,e.pluginName);try{w(e.requestPlugins,e.runOnEndCallbacks,e.scheduleOnDisposeCallbacks)}catch(e){_(e,``)}},e=>_(e,``));return}try{w(null,(e,t)=>t([],[]),()=>{})}catch(e){_(e,``)}function w(_,b,w){let{entries:O,flags:k,write:A,stdinContents:N,stdinResolveDir:z,absWorkingDir:B,nodePaths:V,mangleCache:H}=function(e,t,n,r,i){let o=[],s=[],c=Object.create(null),l=null,u=null;I(o,t,c,n,r),R(o,t,c);let d=P(t,c,`sourcemap`,ee),f=P(t,c,`bundle`,v),p=P(t,c,`splitting`,v),m=P(t,c,`preserveSymlinks`,v),h=P(t,c,`metafile`,v),_=P(t,c,`outfile`,y),b=P(t,c,`outdir`,y),x=P(t,c,`outbase`,y),S=P(t,c,`tsconfig`,y),C=P(t,c,`resolveExtensions`,T),w=P(t,c,`nodePaths`,T),O=P(t,c,`mainFields`,T),k=P(t,c,`conditions`,T),A=P(t,c,`external`,T),j=P(t,c,`packages`,y),N=P(t,c,`alias`,E),z=P(t,c,`loader`,E),B=P(t,c,`outExtension`,E),V=P(t,c,`publicPath`,y),H=P(t,c,`entryNames`,y),U=P(t,c,`chunkNames`,y),W=P(t,c,`assetNames`,y),G=P(t,c,`inject`,T),K=P(t,c,`banner`,E),q=P(t,c,`footer`,E),J=P(t,c,`entryPoints`,D),Y=P(t,c,`absWorkingDir`,y),X=P(t,c,`stdin`,E),ne=P(t,c,`write`,v)??i,Z=P(t,c,`allowOverwrite`,v),re=P(t,c,`mangleCache`,E);if(c.plugins=!0,F(t,c,`in ${e}() call`),d&&o.push(`--sourcemap${d===!0?``:`=${d}`}`),f&&o.push(`--bundle`),Z&&o.push(`--allow-overwrite`),p&&o.push(`--splitting`),m&&o.push(`--preserve-symlinks`),h&&o.push(`--metafile`),_&&o.push(`--outfile=${_}`),b&&o.push(`--outdir=${b}`),x&&o.push(`--outbase=${x}`),S&&o.push(`--tsconfig=${S}`),j&&o.push(`--packages=${j}`),C&&o.push(`--resolve-extensions=${g(C,`resolve extension`)}`),V&&o.push(`--public-path=${V}`),H&&o.push(`--entry-names=${H}`),U&&o.push(`--chunk-names=${U}`),W&&o.push(`--asset-names=${W}`),O&&o.push(`--main-fields=${g(O,`main field`)}`),k&&o.push(`--conditions=${g(k,`condition`)}`),A)for(let e of A)o.push(`--external:${L(e,`external`)}`);if(N)for(let e in N){if(e.indexOf(`=`)>=0)throw Error(`Invalid package name in alias: ${e}`);o.push(`--alias:${e}=${L(N[e],`alias`,e)}`)}if(K)for(let e in K){if(e.indexOf(`=`)>=0)throw Error(`Invalid banner file type: ${e}`);o.push(`--banner:${e}=${L(K[e],`banner`,e)}`)}if(q)for(let e in q){if(e.indexOf(`=`)>=0)throw Error(`Invalid footer file type: ${e}`);o.push(`--footer:${e}=${L(q[e],`footer`,e)}`)}if(G)for(let e of G)o.push(`--inject:${L(e,`inject`)}`);if(z)for(let e in z){if(e.indexOf(`=`)>=0)throw Error(`Invalid loader extension: ${e}`);o.push(`--loader:${e}=${L(z[e],`loader`,e)}`)}if(B)for(let e in B){if(e.indexOf(`=`)>=0)throw Error(`Invalid out extension: ${e}`);o.push(`--out-extension:${e}=${L(B[e],`out extension`,e)}`)}if(J){if(Array.isArray(J))for(let e=0,t=J.length;e<t;e++){let t=J[e];if(typeof t==`object`&&t){let n=Object.create(null),r=P(t,n,`in`,y),i=P(t,n,`out`,y);if(F(t,n,`in entry point at index `+e),r===void 0)throw Error(`Missing property "in" for entry point at index `+e);if(i===void 0)throw Error(`Missing property "out" for entry point at index `+e);s.push([i,r])}else s.push([``,L(t,`entry point at index `+e)])}else for(let e in J)s.push([e,L(J[e],`entry point`,e)])}if(X){let e=Object.create(null),t=P(X,e,`contents`,M),n=P(X,e,`resolveDir`,y),r=P(X,e,`sourcefile`,y),i=P(X,e,`loader`,y);F(X,e,`in "stdin" object`),r&&o.push(`--sourcefile=${r}`),i&&o.push(`--loader=${i}`),n&&(u=n),typeof t==`string`?l=a(t):t instanceof Uint8Array&&(l=t)}let ie=[];if(w)for(let e of w)e+=``,ie.push(e);return{entries:s,flags:o,write:ne,stdinContents:l,stdinResolveDir:u,absWorkingDir:Y,nodePaths:ie,mangleCache:te(re)}}(e,l,u,m,s.hasFS);if(A&&!s.hasFS)throw Error(`The "write" option is unavailable in this environment`);let U={command:`build`,key:t,entries:O,flags:k,write:A,stdinContents:N,stdinResolveDir:z,absWorkingDir:B||d,nodePaths:V,context:h};_&&(U.plugins=_),H&&(U.mangleCache=H);let W=(e,t)=>{let n={errors:K(e.errors,p),warnings:K(e.warnings,p),outputFiles:void 0,metafile:void 0,mangleCache:void 0},r=n.errors.slice(),i=n.warnings.slice();e.outputFiles&&(n.outputFiles=e.outputFiles.map(ne)),e.metafile&&e.metafile.length&&(n.metafile=re(e.metafile)),e.mangleCache&&(n.mangleCache=e.mangleCache),e.writeToStdout!==void 0&&console.log(o(e.writeToStdout).replace(/\n$/,``)),b(n,(e,a)=>{if(r.length>0||e.length>0)return t(G(`Build failed`,r.concat(e),i.concat(a)),null,e,a);t(null,n,e,a)})},q,J;h&&(c[`on-end`]=(e,t)=>new Promise(n=>{W(t,(t,i,a,o)=>{let s={errors:a,warnings:o};J&&J(t,i),q=void 0,J=void 0,r(e,s),n()})})),n(i,U,(e,a)=>{if(e)return f(Error(e),null);if(!h)return W(a,(e,t)=>(w(),f(e,t)));if(a.errors.length>0)return f(G(`Context failed`,a.errors,a.warnings),null);let o=!1;i.ref(),f(null,{rebuild:()=>q||=new Promise((e,r)=>{let a;J=(t,n)=>{a||=()=>t?r(t):e(n)};let o=()=>{n(i,{command:`rebuild`,key:t},(e,t)=>{e?r(Error(e)):a?a():o()})};o()}),watch:(e={})=>new Promise((r,a)=>{if(!s.hasFS)throw Error(`Cannot use the "watch" API in this environment`);let o={},c=P(e,o,`delay`,x);F(e,o,`in watch() call`);let l={command:`watch`,key:t};c&&(l.delay=c),n(i,l,e=>{e?a(Error(e)):r(void 0)})}),serve:(e={})=>new Promise((a,o)=>{if(!s.hasFS)throw Error(`Cannot use the "serve" API in this environment`);let l={},u=P(e,l,`port`,S),d=P(e,l,`host`,y),f=P(e,l,`servedir`,y),p=P(e,l,`keyfile`,y),m=P(e,l,`certfile`,y),h=P(e,l,`fallback`,y),g=P(e,l,`cors`,E),_=P(e,l,`onRequest`,C);F(e,l,`in serve() call`);let v={command:`serve`,key:t,onRequest:!!_};if(u!==void 0&&(v.port=u),d!==void 0&&(v.host=d),f!==void 0&&(v.servedir=f),p!==void 0&&(v.keyfile=p),m!==void 0&&(v.certfile=m),h!==void 0&&(v.fallback=h),g){let e={},t=P(g,e,`origin`,j);F(g,e,`on "cors" object`),Array.isArray(t)?v.corsOrigin=t:t!==void 0&&(v.corsOrigin=[t])}n(i,v,(e,t)=>{if(e)return o(Error(e));_&&(c[`serve-request`]=(e,t)=>{_(t.args),r(e,{})}),a(t)})}),cancel:()=>new Promise(e=>{if(o)return e();n(i,{command:`cancel`,key:t},()=>{e()})}),dispose:()=>new Promise(e=>{if(o)return e();o=!0,n(i,{command:`dispose`,key:t},()=>{e(),w(),i.unref()})})})})}}(n,f,w,O,h,e,p,i,s,c,(e,t)=>{try{l(e,t)}finally{h.unref()}})},transform:({callName:t,refs:n,input:r,options:i,isTTY:o,fs:s,callback:c})=>{let l=V(),u=u=>{try{if(typeof r!=`string`&&!(r instanceof Uint8Array))throw Error(`The input to "transform" must be a string or a Uint8Array`);let{flags:e,mangleCache:d}=z(t,i,o,h),f={command:`transform`,flags:e,inputFS:u!==null,input:u===null?typeof r==`string`?a(r):r:a(u)};d&&(f.mangleCache=d),w(n,f,(e,t)=>{if(e)return c(Error(e),null);let n=K(t.errors,l),r=K(t.warnings,l),i=1,a=()=>{if(--i===0){let e={warnings:r,code:t.code,map:t.map,mangleCache:void 0,legalComments:void 0};`legalComments`in t&&(e.legalComments=t?.legalComments),t.mangleCache&&(e.mangleCache=t?.mangleCache),c(null,e)}};if(n.length>0)return c(G(`Transform failed`,n,r),null);t.codeFS&&(i++,s.readFile(t.code,(e,n)=>{e===null?(t.code=n,a()):c(e,null)})),t.mapFS&&(i++,s.readFile(t.map,(e,n)=>{e===null?(t.map=n,a()):c(e,null)})),a()})}catch(t){let r=[];try{I(r,i,{},o,h)}catch{}let a=U(t,e,l,void 0,``);w(n,{command:`error`,flags:r,error:a},()=>{a.detail=l.load(a.detail),c(G(`Transform failed`,[a],[]),null)})}};if((typeof r==`string`||r instanceof Uint8Array)&&r.length>1048576){let e=u;u=()=>s.writeFile(r,e)}u(null)},formatMessages:({callName:e,refs:t,messages:n,options:r,callback:i})=>{if(!r)throw Error(`Missing second argument in ${e}() call`);let a={},o=P(r,a,`kind`,y),s=P(r,a,`color`,v),c=P(r,a,`terminalWidth`,x),l=P(r,a,`logStyle`,y);if(F(r,a,`in ${e}() call`),o===void 0)throw Error(`Missing "kind" in ${e}() call`);if(o!==`error`&&o!==`warning`)throw Error(`Expected "kind" to be "error" or "warning" in ${e}() call`);let u={command:`format-msgs`,messages:J(n,`messages`,null,``,c),isWarning:o===`warning`};s!==void 0&&(u.color=s),c!==void 0&&(u.terminalWidth=c),l!==void 0&&(u.logStyle=l),w(t,u,(e,t)=>{if(e)return i(Error(e),null);i(null,t.messages)})},analyzeMetafile:({callName:e,refs:t,metafile:n,options:r,callback:i})=>{r===void 0&&(r={});let a={},o=P(r,a,`color`,v),s=P(r,a,`verbose`,v);F(r,a,`in ${e}() call`);let c={command:`analyze-metafile`,metafile:n};o!==void 0&&(c.color=o),s!==void 0&&(c.verbose=s),w(t,c,(e,t)=>{if(e)return i(Error(e),null);i(null,t.result)})}}}}({writeToStdin(e){l.postMessage(e)},isSync:!1,hasFS:!1,esbuild:n});await b,rt=()=>{l.terminate(),it=rt=Q=void 0},it={build:e=>new Promise((t,n)=>{d.then(n),O.buildOrContext({callName:`build`,refs:null,options:e,isTTY:!1,defaultWD:`/`,callback:(e,r)=>e?n(e):t(r)})}),context:e=>new Promise((t,n)=>{d.then(n),O.buildOrContext({callName:`context`,refs:null,options:e,isTTY:!1,defaultWD:`/`,callback:(e,r)=>e?n(e):t(r)})}),transform:(e,t)=>new Promise((n,r)=>{d.then(r),O.transform({callName:`transform`,refs:null,input:e,options:t||{},isTTY:!1,fs:{readFile(e,t){t(Error(`Internal error`),null)},writeFile(e,t){t(null)}},callback:(e,t)=>e?r(e):n(t)})}),formatMessages:(e,t)=>new Promise((n,r)=>{d.then(r),O.formatMessages({callName:`formatMessages`,refs:null,messages:e,options:t,callback:(e,t)=>e?r(e):n(t)})}),analyzeMetafile:(e,t)=>new Promise((n,r)=>{d.then(r),O.analyzeMetafile({callName:`analyzeMetafile`,refs:null,metafile:typeof e==`string`?e:JSON.stringify(e),options:t,callback:(e,t)=>e?r(e):n(t)})})}},st=n;export{le as analyzeMetafile,tt as analyzeMetafileSync,ae as build,ue as buildSync,oe as context,st as default,ce as formatMessages,et as formatMessagesSync,at as initialize,nt as stop,se as transform,de as transformSync,ie as version};