import{r as e,t}from"./rolldown-runtime-BLXQ4ufn.js";import{t as i}from"./preload-helper-DnBDXGB9.js";var u=t((e=>{var t=Symbol.for(`react.transitional.element`),n=Symbol.for(`react.portal`),r=Symbol.for(`react.fragment`),i=Symbol.for(`react.strict_mode`),a=Symbol.for(`react.profiler`),o=Symbol.for(`react.consumer`),s=Symbol.for(`react.context`),c=Symbol.for(`react.forward_ref`),l=Symbol.for(`react.suspense`),u=Symbol.for(`react.memo`),d=Symbol.for(`react.lazy`),f=Symbol.for(`react.activity`),p=Symbol.for(`react.view_transition`),m=Symbol.iterator,h={isMounted:function(){return!1},enqueueForceUpdate:function(){},enqueueReplaceState:function(){},enqueueSetState:function(){}},g=Object.assign,ee={};function _(e,t,n){this.props=e,this.context=t,this.refs=ee,this.updater=n||h}function v(){}_.prototype.isReactComponent={},_.prototype.setState=function(e,t){if(typeof e!=`object`&&typeof e!=`function`&&e!=null)throw Error(`takes an object of state variables to update or a function which returns an object of state variables.`);this.updater.enqueueSetState(this,e,t,`setState`)},_.prototype.forceUpdate=function(e){this.updater.enqueueForceUpdate(this,e,`forceUpdate`)},v.prototype=_.prototype;function y(e,t,n){this.props=e,this.context=t,this.refs=ee,this.updater=n||h}var b=y.prototype=new v;b.constructor=y,g(b,_.prototype),b.isPureReactComponent=!0;var x=Array.isArray;function te(){}var S={H:null,A:null,T:null,S:null},ne=Object.prototype.hasOwnProperty;function re(e,n,r){var i=r.ref;return{$$typeof:t,type:e,key:n,ref:i===void 0?null:i,props:r}}function C(e){return typeof e==`object`&&!!e&&e.$$typeof===t}var ie=/\/+/g;function w(e,t){return typeof e==`object`&&e&&e.key!=null?function(e){var t={"=":`=0`,":":`=2`};return`$`+e.replace(/[=:]/g,function(e){return t[e]})}(``+e.key):t.toString(36)}function T(e,r,i,a,o){var s=typeof e;(s===`undefined`||s===`boolean`)&&(e=null);var c=!1;if(e===null)c=!0;else switch(s){case`bigint`:case`string`:case`number`:c=!0;break;case`object`:switch(e.$$typeof){case t:case n:c=!0;break;case d:return c=e._init,T(c(e._payload),r,i,a,o)}}if(c)return o=o(e),c=a===``?`.`+w(e,0):a,x(o)?(i=``,c!=null&&(i=c.replace(ie,`$&/`)+`/`),T(o,r,i,``,function(e){return e})):o!=null&&(C(o)&&(o=function(e,t){return re(e.type,t,e.props)}(o,i+(o.key==null||e&&e.key===o.key?``:(``+o.key).replace(ie,`$&/`)+`/`)+c)),r.push(o)),1;c=0;var l=a===``?`.`:a+`:`;if(x(e))for(var u=0;u<e.length;u++)a=e[u],s=l+w(a,u),c+=T(a,r,i,s,o);else if(typeof(u=function(e){return typeof e!=`object`||!e?null:typeof(e=m&&e[m]||e[`@@iterator`])==`function`?e:null}(e))==`function`)for(e=u.call(e),u=0;!(a=e.next()).done;)a=a.value,s=l+w(a,u++),c+=T(a,r,i,s,o);else if(s===`object`){if(typeof e.then==`function`)return T(function(e){switch(e.status){case`fulfilled`:return e.value;case`rejected`:throw e.reason;default:switch(typeof e.status==`string`?e.then(te,te):(e.status=`pending`,e.then(function(t){e.status===`pending`&&(e.status=`fulfilled`,e.value=t)},function(t){e.status===`pending`&&(e.status=`rejected`,e.reason=t)})),e.status){case`fulfilled`:return e.value;case`rejected`:throw e.reason}}throw e}(e),r,i,a,o);throw r=String(e),Error(`Objects are not valid as a React child (found: `+(r===`[object Object]`?`object with keys {`+Object.keys(e).join(`, `)+`}`:r)+`). If you meant to render a collection of children, use an array instead.`)}return c}function E(e,t,n){if(e==null)return e;var r=[],i=0;return T(e,r,``,``,function(e){return t.call(n,e,i++)}),r}function D(e){if(e._status===-1){var t=(0,e._result)();t.then(function(n){(e._status===0||e._status===-1)&&(e._status=1,e._result=n,t.status===void 0&&(t.status=`fulfilled`,t.value=n))},function(n){(e._status===0||e._status===-1)&&(e._status=2,e._result=n,t.status===void 0&&(t.status=`rejected`,t.reason=n))}),e._status===-1&&(e._status=0,e._result=t)}if(e._status===1)return e._result.default;throw e._result}var O=typeof reportError==`function`?reportError:function(e){if(typeof window==`object`&&typeof window.ErrorEvent==`function`){var t=new window.ErrorEvent(`error`,{bubbles:!0,cancelable:!0,message:typeof e==`object`&&e&&typeof e.message==`string`?String(e.message):String(e),error:e});if(!window.dispatchEvent(t))return}else if(typeof process==`object`&&typeof process.emit==`function`){process.emit(`uncaughtException`,e);return}console.error(e)};function k(e){var t=S.T,n={};n.types=t===null?null:t.types,S.T=n;try{var r=e(),i=S.S;i!==null&&i(n,r),typeof r==`object`&&r&&typeof r.then==`function`&&r.then(te,O)}catch(e){O(e)}finally{t!==null&&n.types!==null&&(t.types=n.types),S.T=t}}function A(e){var t=S.T;if(t!==null){var n=t.types;n===null?t.types=[e]:n.indexOf(e)===-1&&n.push(e)}else k(A.bind(null,e))}var ae={map:E,forEach:function(e,t,n){E(e,function(){t.apply(this,arguments)},n)},count:function(e){var t=0;return E(e,function(){t++}),t},toArray:function(e){return E(e,function(e){return e})||[]},only:function(e){if(!C(e))throw Error(`React.Children.only expected to receive a single React element child.`);return e}};e.Activity=f,e.Children=ae,e.Component=_,e.Fragment=r,e.Profiler=a,e.PureComponent=y,e.StrictMode=i,e.Suspense=l,e.ViewTransition=p,e.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE=S,e.__COMPILER_RUNTIME={__proto__:null,c:function(e){return S.H.useMemoCache(e)}},e.addTransitionType=A,e.cache=function(e){return function(){return e.apply(null,arguments)}},e.cacheSignal=function(){return null},e.cloneElement=function(e,t,n){if(e==null)throw Error(`The argument must be a React element, but you passed `+e+`.`);var r=g({},e.props),i=e.key;if(t!=null)for(a in t.key!==void 0&&(i=``+t.key),t)!ne.call(t,a)||a===`key`||a===`__self`||a===`__source`||a===`ref`&&t.ref===void 0||(r[a]=t[a]);var a=arguments.length-2;if(a===1)r.children=n;else if(1<a){for(var o=Array(a),s=0;s<a;s++)o[s]=arguments[s+2];r.children=o}return re(e.type,i,r)},e.createContext=function(e){return e={$$typeof:s,_currentValue:e,_currentValue2:e,_threadCount:0,Provider:null,Consumer:null},e.Provider=e,e.Consumer={$$typeof:o,_context:e},e},e.createElement=function(e,t,n){var r,i={},a=null;if(t!=null)for(r in t.key!==void 0&&(a=``+t.key),t)ne.call(t,r)&&r!==`key`&&r!==`__self`&&r!==`__source`&&(i[r]=t[r]);var o=arguments.length-2;if(o===1)i.children=n;else if(1<o){for(var s=Array(o),c=0;c<o;c++)s[c]=arguments[c+2];i.children=s}if(e&&e.defaultProps)for(r in o=e.defaultProps)i[r]===void 0&&(i[r]=o[r]);return re(e,a,i)},e.createRef=function(){return{current:null}},e.forwardRef=function(e){return{$$typeof:c,render:e}},e.isValidElement=C,e.lazy=function(e){return{$$typeof:d,_payload:{_status:-1,_result:e},_init:D}},e.memo=function(e,t){return{$$typeof:u,type:e,compare:t===void 0?null:t}},e.startTransition=k,e.unstable_useCacheRefresh=function(){return S.H.useCacheRefresh()},e.use=function(e){return S.H.use(e)},e.useActionState=function(e,t,n){return S.H.useActionState(e,t,n)},e.useCallback=function(e,t){return S.H.useCallback(e,t)},e.useContext=function(e){return S.H.useContext(e)},e.useDebugValue=function(){},e.useDeferredValue=function(e,t){return S.H.useDeferredValue(e,t)},e.useEffect=function(e,t){return S.H.useEffect(e,t)},e.useEffectEvent=function(e){return S.H.useEffectEvent(e)},e.useId=function(){return S.H.useId()},e.useImperativeHandle=function(e,t,n){return S.H.useImperativeHandle(e,t,n)},e.useInsertionEffect=function(e,t){return S.H.useInsertionEffect(e,t)},e.useLayoutEffect=function(e,t){return S.H.useLayoutEffect(e,t)},e.useMemo=function(e,t){return S.H.useMemo(e,t)},e.useOptimistic=function(e,t){return S.H.useOptimistic(e,t)},e.useReducer=function(e,t,n){return S.H.useReducer(e,t,n)},e.useRef=function(e){return S.H.useRef(e)},e.useState=function(e){return S.H.useState(e)},e.useSyncExternalStore=function(e,t,n){return S.H.useSyncExternalStore(e,t,n)},e.useTransition=function(){return S.H.useTransition()},e.version=`19.3.1`})),n=t(((e,t)=>{t.exports=u()})),a=e(n(),1),o=e=>{let t,n=new Set,r=(e,r)=>{let i=typeof e==`function`?e(t):e;if(!Object.is(i,t)){let e=t;t=r??(typeof i!=`object`||!i)?i:Object.assign({},t,i),n.forEach(n=>n(t,e))}},i=()=>t,a={setState:r,getState:i,getInitialState:()=>o,subscribe:e=>(n.add(e),()=>n.delete(e))},o=t=e(r,i,a);return a},s=e=>e;function c(e,t=s){let n=a.useSyncExternalStore(e.subscribe,a.useCallback(()=>t(e.getState()),[e,t]),()=>t(e.getInitialState()));return a.useDebugValue(n),n}var l=e=>{let t=e?o(e):o,n=e=>c(t,e);return Object.assign(n,t),n},r=(e=>e?l(e):l),d={quad:[`rear right`,`front right`,`rear left`,`front left`],hex:[`rear right`,`front right`,`rear left`,`front left`,`right`,`left`]},f=e=>{let t=e.topPlate.y+e.topPlate.t/2,n=e.armThickness/2+.001,r=e.bottomPlate.y-e.bottomPlate.t/2,i=e.armThickness/2,a=[];return e.motors.forEach(([t,n],r)=>{let o=r+1,s=d[e.layout][r],c=Math.hypot(t,n),l=Math.atan2(-t/c,-n/c);a.push({id:`motor:${o}`,accepts:`motor`,label:`Motor ${o}, ${s}`,position:[t,i,n],yaw:l,explode:[0,.035,0],motorIndex:o}),a.push({id:`prop:${o}`,accepts:`prop`,label:`Propeller ${o}, ${s}`,position:[t,i,n],yaw:l,explode:[0,.075,0],motorIndex:o}),a.push({id:`esc:${o}`,accepts:`esc`,label:`Arm ESC ${o}, ${s}`,position:[t*.56,i,n*.56],yaw:Math.atan2(t/c,n/c),explode:[0,.018,0],motorIndex:o,clearance:[e.armWidth+.01,.012,.06]})}),a.push({id:`pdb`,accepts:`pdb`,label:`Power distribution`,position:[0,n+.002,e.stackZ],explode:[0,.02,0]},{id:`esc:stack`,accepts:`esc`,label:`4-in-1 ESC stack`,position:[0,n+.0075,e.stackZ],explode:[0,.045,0]},{id:`fc`,accepts:`fc`,label:`Flight controller`,position:[0,n+.0165,e.stackZ],explode:[0,.075,0]},{id:`baro`,accepts:`baro`,label:`External barometer`,position:[-.012,n+.0015,e.stackZ+.03],explode:[-.05,.03,.02]},{id:`rx`,accepts:`rx`,label:`Radio receiver`,position:[.009,n+.0015,e.rearZ],explode:[.05,.02,.03]},{id:`vtx`,accepts:`vtx`,label:`Video transmitter`,position:[0,n+.0095,e.rearZ],explode:[0,.055,.05]},{id:`antenna`,accepts:`antenna`,label:`VTX antenna`,position:[0,n+.012,e.gps[2]+.024],explode:[0,.135,.05]},{id:`camera`,accepts:`camera`,label:`FPV camera`,position:[0,n+5e-4,e.cameraZ],explode:[0,.03,-.08]},{id:`battery`,accepts:`battery`,label:`Battery rail`,position:[0,t+.0015,e.topPlate.z],explode:[0,.135,0],slide:.05,clearance:e.batteryClearance},{id:`gps`,accepts:`gps`,label:`GPS mast`,position:e.gps,explode:[0,.13,.05]},{id:`lidar`,accepts:`lidar`,label:`LiDAR mount`,position:e.lidar,explode:[0,.16,-.05]},{id:`flow`,accepts:`flow`,label:`Belly flow sensor`,position:[0,r,e.bottomPlate.z-e.bottomPlate.d*.3],inverted:!0,explode:[0,-.05,0]},{id:`sonar`,accepts:`sonar`,label:`Proximity ring`,position:[0,n+.0025,e.stackZ],explode:[0,.01,0]},{id:`cargo`,accepts:`cargo`,label:`Cargo rail`,position:[0,r-e.cargoY,e.bottomPlate.z+e.bottomPlate.d*.05],inverted:!0,explode:[0,-.09,0],slide:.05},{id:`led`,accepts:`led`,label:`Status LEDs`,position:[0,r,e.bottomPlate.z+e.bottomPlate.d*.42],inverted:!0,explode:[0,-.03,.05]},{id:`buzzer`,accepts:`buzzer`,label:`Lost-model buzzer`,position:[-.011,n+.0015,e.rearZ],explode:[-.05,.02,.05]}),a},p=(e,t)=>{let n=[];for(let t of[e.bottomPlate,e.topPlate])n.push({solid:{shape:`box`,size:[t.w,t.t,t.d],at:[0,t.y,t.z],massFrac:0},volume:t.w*t.t*t.d*.55});for(let e of t){let t=e.tip[0]-e.root[0],r=e.tip[1]-e.root[1],i=Math.hypot(t,r);n.push({solid:{shape:`box`,size:[e.width,e.thickness,i],at:[(e.tip[0]+e.root[0])/2,0,(e.tip[1]+e.root[1])/2],massFrac:0,yaw:Math.atan2(t,r)},volume:e.width*e.thickness*i})}if(e.duct){let{radius:t,height:r,y:i}=e.duct;for(let[a,o]of e.motors)for(let e=0;e<12;e++){let s=e/12*Math.PI*2,c=2*Math.PI*t/12;n.push({solid:{shape:`box`,size:[c,r,.0016],at:[a+t*Math.sin(s),i,o+t*Math.cos(s)],massFrac:0,yaw:s},volume:c*r*.0016*.8})}}let r=n.reduce((e,t)=>e+t.volume,0),i=(e.bottomPlate.y+e.topPlate.y)/2,a=n.map(e=>({...e.solid,massFrac:.86*e.volume/r}));return a.push({shape:`box`,size:[e.topPlate.w,Math.abs(e.topPlate.y-e.bottomPlate.y),e.topPlate.d],at:[0,i,e.topPlate.z],massFrac:.14}),a},m=e=>{let t=e.motors.map((t,n)=>({tip:t,root:e.armRoots?.[n]??[t[0]*.12,t[1]*.12],width:e.armWidth,thickness:e.armThickness})),n=e.duct?e.duct.radius:e.armWidth,r=2*(Math.max(...e.motors.map(e=>Math.abs(e[0])))+n),i=2*(Math.max(...e.motors.map(e=>Math.abs(e[1])))+n);return{kind:`frame`,group:`frames`,id:e.id,name:e.name,summary:e.summary,massG:e.massG,size:[r,e.topPlate.y-e.bottomPlate.y+.004,i],solids:p(e,t),pads:[],bonds:[],layout:e.layout,wheelbaseMm:e.wheelbaseMm,maxPropInch:e.maxPropInch,arms:t,armY:0,bottomPlate:e.bottomPlate,topPlate:e.topPlate,standoffs:e.standoffs,...e.duct?{duct:e.duct}:{},stackPatterns:e.stackPatterns,dragCdA:e.dragCdA,armStrengthN:e.armStrengthN,payloadLimitG:e.payloadLimitG,sockets:f(e),style:e.style}},h=Math.sin(Math.PI/3)*.23,g=[m({id:`frame-3-cinewhoop`,name:`3" Cinewhoop Ducted`,style:`cinewhoop`,layout:`quad`,summary:`Full propeller ducts. Survives bumps and gains static thrust, but the ducts catch the wind.`,massG:98,wheelbaseMm:142,maxPropInch:3,motors:[[.05,.05],[.05,-.05],[-.05,.05],[-.05,-.05]],armWidth:.009,armThickness:.0035,bottomPlate:{w:.046,d:.108,y:-.0028,t:.0025,z:0},topPlate:{w:.034,d:.096,y:.0255,t:.002,z:0},standoffs:[[.014,-.042],[-.014,-.042],[.014,.042],[-.014,.042]],duct:{radius:.0415,height:.02,y:.012,thrustGain:1.12},stackPatterns:[`20x20`,`30.5x30.5`],dragCdA:[.0125,.021,.0125],armStrengthN:420,payloadLimitG:190,stackZ:.002,cameraZ:-.046,rearZ:.036,gps:[0,.0265,.052],lidar:[0,.0265,-.034],batteryClearance:[.05,.05,.09],cargoY:0}),m({id:`frame-5-truex`,name:`5" Freestyle True-X Carbon`,style:`truex`,layout:`quad`,summary:`Symmetric 225 mm X with 5 mm arms. Equal roll and pitch inertia, the reference freestyle airframe.`,massG:142,wheelbaseMm:225,maxPropInch:5.1,motors:[[.0795,.0795],[.0795,-.0795],[-.0795,.0795],[-.0795,-.0795]],armWidth:.0135,armThickness:.005,bottomPlate:{w:.044,d:.128,y:-.0036,t:.0025,z:0},topPlate:{w:.036,d:.142,y:.0305,t:.0022,z:0},standoffs:[[.0145,-.058],[-.0145,-.058],[.0145,-.03],[-.0145,-.03],[.0145,.058],[-.0145,.058]],stackPatterns:[`20x20`,`30.5x30.5`],dragCdA:[.0118,.0205,.0098],armStrengthN:900,payloadLimitG:250,stackZ:0,cameraZ:-.056,rearZ:.044,gps:[0,.0316,.06],lidar:[0,.0316,-.058],batteryClearance:[.05,.055,.12],cargoY:0}),m({id:`frame-5-deadcat`,name:`5" Deadcat Long-Range`,style:`deadcat`,layout:`quad`,summary:`Front arms swept wide and back so no propeller enters the camera view. The rotor centroid sits behind the nose.`,massG:156,wheelbaseMm:240,maxPropInch:5.1,motors:[[.071,.088],[.106,-.05],[-.071,.088],[-.106,-.05]],armRoots:[[.008,.02],[.012,-.016],[-.008,.02],[-.012,-.016]],armWidth:.013,armThickness:.005,bottomPlate:{w:.046,d:.156,y:-.0036,t:.0025,z:-.008},topPlate:{w:.038,d:.166,y:.0305,t:.0022,z:-.008},standoffs:[[.0155,-.08],[-.0155,-.08],[.0155,-.03],[-.0155,-.03],[.0155,.058],[-.0155,.058]],stackPatterns:[`20x20`,`30.5x30.5`],dragCdA:[.013,.022,.0096],armStrengthN:850,payloadLimitG:450,stackZ:-.002,cameraZ:-.078,rearZ:.046,gps:[0,.0316,.066],lidar:[0,.0316,-.078],batteryClearance:[.055,.06,.14],cargoY:0}),m({id:`frame-7-hframe`,name:`7" Heavy-Lift H-Frame`,style:`hframe`,layout:`quad`,summary:`Twin longerons and cross booms carry a long payload bay. High pitch inertia, high payload limit.`,massG:238,wheelbaseMm:312,maxPropInch:7.1,motors:[[.118,.102],[.118,-.102],[-.118,.102],[-.118,-.102]],armRoots:[[.01,.102],[.01,-.102],[-.01,.102],[-.01,-.102]],armWidth:.017,armThickness:.006,bottomPlate:{w:.062,d:.232,y:-.0043,t:.003,z:0},topPlate:{w:.05,d:.226,y:.0375,t:.0025,z:0},standoffs:[[.021,-.105],[-.021,-.105],[.021,-.045],[-.021,-.045],[.021,.045],[-.021,.045],[.021,.105],[-.021,.105]],stackPatterns:[`20x20`,`30.5x30.5`],dragCdA:[.0225,.036,.0175],armStrengthN:1300,payloadLimitG:1200,stackZ:0,cameraZ:-.1,rearZ:.066,gps:[0,.0388,.118],lidar:[0,.0388,-.1025],batteryClearance:[.075,.065,.16],cargoY:.003}),m({id:`frame-8-hex`,name:`8" Hexacopter Carbon`,style:`hex`,layout:`hex`,summary:`Six 230 mm arms. Can keep roll, pitch and altitude after losing one motor if the firmware reallocates thrust.`,massG:455,wheelbaseMm:460,maxPropInch:8.2,motors:[[.115,h],[.115,-h],[-.115,h],[-.115,-h],[.23,0],[-.23,0]],armWidth:.02,armThickness:.007,bottomPlate:{w:.13,d:.15,y:-.005,t:.003,z:0},topPlate:{w:.11,d:.17,y:.041,t:.0025,z:0},standoffs:[[.042,-.062],[-.042,-.062],[.056,0],[-.056,0],[.042,.062],[-.042,.062]],stackPatterns:[`20x20`,`30.5x30.5`],dragCdA:[.034,.062,.034],armStrengthN:1600,payloadLimitG:2500,stackZ:0,cameraZ:-.066,rearZ:.056,gps:[0,.0423,.094],lidar:[0,.0423,-.074],batteryClearance:[.09,.07,.17],cargoY:.004})],ee=Math.PI/180,_=Math.PI*2,v=9.80665,y=1.225,b=.0254;_/60;var x=(e,t,n)=>e<t?t:e>n?n:e,te=(e,t,n)=>e+(t-e)*n,S=(e,t,n)=>Math.sqrt(e*e+t*t+n*n),ne=(e,t,n)=>{let r=x((n-e)/(t-e),0,1);return r*r*(3-2*r)},re=(e,t,n)=>{let r=e.length;if(n<=e[0])return t[0];if(n>=e[r-1])return t[r-1];let i=1;for(;e[i]<n;)i++;let a=(n-e[i-1])/(e[i]-e[i-1]);return t[i-1]+(t[i]-t[i-1])*a},C=class e{x=0;y=0;z=0;constructor(e=0,t=0,n=0){this.x=e,this.y=t,this.z=n}static from(t){return new e(t.x,t.y,t.z)}set(e,t,n){return this.x=e,this.y=t,this.z=n,this}copy(e){return this.set(e.x,e.y,e.z)}clone(){return new e(this.x,this.y,this.z)}add(e){return this.set(this.x+e.x,this.y+e.y,this.z+e.z)}addScaled(e,t){return this.set(this.x+e.x*t,this.y+e.y*t,this.z+e.z*t)}sub(e){return this.set(this.x-e.x,this.y-e.y,this.z-e.z)}subVectors(e,t){return this.set(e.x-t.x,e.y-t.y,e.z-t.z)}scale(e){return this.set(this.x*e,this.y*e,this.z*e)}negate(){return this.set(-this.x,-this.y,-this.z)}dot(e){return this.x*e.x+this.y*e.y+this.z*e.z}crossVectors(e,t){return this.set(e.y*t.z-e.z*t.y,e.z*t.x-e.x*t.z,e.x*t.y-e.y*t.x)}lengthSq(){return this.x*this.x+this.y*this.y+this.z*this.z}length(){return Math.sqrt(this.lengthSq())}distanceTo(e){return S(this.x-e.x,this.y-e.y,this.z-e.z)}normalize(){let e=this.length();return e>1e-300?this.scale(1/e):this.set(0,0,0)}lerp(e,t){return this.set(this.x+(e.x-this.x)*t,this.y+(e.y-this.y)*t,this.z+(e.z-this.z)*t)}isFinite(){return Number.isFinite(this.x)&&Number.isFinite(this.y)&&Number.isFinite(this.z)}},ie=class e{m;constructor(){this.m=new Float64Array(9),this.identity()}static diagonal(t,n,r){let i=new e;return i.m[0]=t,i.m[4]=n,i.m[8]=r,i}identity(){return this.m.fill(0),this.m[0]=this.m[4]=this.m[8]=1,this}zero(){return this.m.fill(0),this}copy(e){return this.m.set(e.m),this}clone(){return new e().copy(this)}get(e,t){return this.m[e*3+t]}add(e){for(let t=0;t<9;t++)this.m[t]+=e.m[t];return this}setFromQuat(e){let{x:t,y:n,z:r,w:i}=e,a=this.m;return a[0]=1-2*(n*n+r*r),a[1]=2*(t*n-i*r),a[2]=2*(t*r+i*n),a[3]=2*(t*n+i*r),a[4]=1-2*(t*t+r*r),a[5]=2*(n*r-i*t),a[6]=2*(t*r-i*n),a[7]=2*(n*r+i*t),a[8]=1-2*(t*t+n*n),this}multiplyMatrices(e,t){let n=e.m,r=t.m;for(let e=0;e<3;e++)for(let t=0;t<3;t++)this.m[e*3+t]=n[e*3]*r[t]+n[e*3+1]*r[3+t]+n[e*3+2]*r[6+t];return this}transpose(){let e=this.m,t=e[1];return e[1]=e[3],e[3]=t,t=e[2],e[2]=e[6],e[6]=t,t=e[5],e[5]=e[7],e[7]=t,this}transform(e,t){let n=this.m,r=n[0]*e.x+n[1]*e.y+n[2]*e.z,i=n[3]*e.x+n[4]*e.y+n[5]*e.z,a=n[6]*e.x+n[7]*e.y+n[8]*e.z;return t.x=r,t.y=i,t.z=a,t}determinant(){let e=this.m;return e[0]*(e[4]*e[8]-e[5]*e[7])-e[1]*(e[3]*e[8]-e[5]*e[6])+e[2]*(e[3]*e[7]-e[4]*e[6])}setInverse(e){let[t,n,r,i,a,o,s,c,l]=e.m,u=a*l-o*c,d=o*s-i*l,f=i*c-a*s,p=t*u+n*d+r*f;if(!Number.isFinite(p)||Math.abs(p)<1e-300)throw Error(`Mat3 is singular`);let m=1/p,h=this.m;return h[0]=u*m,h[1]=(r*c-n*l)*m,h[2]=(n*o-r*a)*m,h[3]=d*m,h[4]=(t*l-r*s)*m,h[5]=(r*i-t*o)*m,h[6]=f*m,h[7]=(n*s-t*c)*m,h[8]=(t*a-n*i)*m,this}eigenSymmetric(){let e=Array.from(this.m),t=[1,0,0,0,1,0,0,0,1];for(let n=0;n<32&&!(Math.abs(e[1])+Math.abs(e[2])+Math.abs(e[5])<1e-14*(Math.abs(e[0])+Math.abs(e[4])+Math.abs(e[8])));n++)for(let[n,r]of[[0,1],[0,2],[1,2]]){let i=e[n*3+r];if(i===0)continue;let a=(e[r*4]-e[n*4])/(2*i),o=(a>=0?1:-1)/(Math.abs(a)+Math.sqrt(a*a+1)),s=1/Math.sqrt(o*o+1),c=o*s;for(let t=0;t<3;t++){let i=e[t*3+n],a=e[t*3+r];e[t*3+n]=s*i-c*a,e[t*3+r]=c*i+s*a}for(let i=0;i<3;i++){let a=e[n*3+i],o=e[r*3+i];e[n*3+i]=s*a-c*o,e[r*3+i]=c*a+s*o;let l=t[i*3+n],u=t[i*3+r];t[i*3+n]=s*l-c*u,t[i*3+r]=c*l+s*u}}let n=[0,1,2].sort((t,n)=>e[t*4]-e[n*4]),r=t=>e[n[t]*4],i=e=>new C(t[n[e]],t[3+n[e]],t[6+n[e]]).normalize();return{values:[r(0),r(1),r(2)],vectors:[i(0),i(1),i(2)]}}},w=class{origin=new C;dir=new C(0,0,-1);set(e,t){return this.origin.copy(e),this.dir.copy(t).normalize(),this}},T=class e{min=new C(1/0,1/0,1/0);max=new C(-1/0,-1/0,-1/0);static fromCenter(t,n,r,i){let a=new e;return a.min.set(t.x-n,t.y-r,t.z-i),a.max.set(t.x+n,t.y+r,t.z+i),a}expandPoint(e){return this.min.set(Math.min(this.min.x,e.x),Math.min(this.min.y,e.y),Math.min(this.min.z,e.z)),this.max.set(Math.max(this.max.x,e.x),Math.max(this.max.y,e.y),Math.max(this.max.z,e.z)),this}union(e){return this.expandPoint(e.min).expandPoint(e.max)}overlaps(e){return this.min.x<=e.max.x&&this.max.x>=e.min.x&&this.min.y<=e.max.y&&this.max.y>=e.min.y&&this.min.z<=e.max.z&&this.max.z>=e.min.z}contains(e){return e.x>=this.min.x&&e.x<=this.max.x&&e.y>=this.min.y&&e.y<=this.max.y&&e.z>=this.min.z&&e.z<=this.max.z}raycast(e,t=1/0){let n=0,r=t;for(let t of[`x`,`y`,`z`]){let i=1/e.dir[t],a=(this.min[t]-e.origin[t])*i,o=(this.max[t]-e.origin[t])*i;if(i<0&&([a,o]=[o,a]),a>n&&(n=a),o<r&&(r=o),n>r)return-1}return n}},E=class{center=new C;half=new C;axes=[new C(1,0,0),new C(0,1,0),new C(0,0,1)];set(e,t,n){return this.center.copy(e),this.half.copy(t),n.rotate({x:1,y:0,z:0},this.axes[0]),n.rotate({x:0,y:1,z:0},this.axes[1]),n.rotate({x:0,y:0,z:1},this.axes[2]),this}bounds(e){let[t,n,r]=this.axes,i=this.half,a=Math.abs(t.x)*i.x+Math.abs(n.x)*i.y+Math.abs(r.x)*i.z,o=Math.abs(t.y)*i.x+Math.abs(n.y)*i.y+Math.abs(r.y)*i.z,s=Math.abs(t.z)*i.x+Math.abs(n.z)*i.y+Math.abs(r.z)*i.z;return e.min.set(this.center.x-a,this.center.y-o,this.center.z-s),e.max.set(this.center.x+a,this.center.y+o,this.center.z+s),e}radius(e){let[t,n,r]=this.axes;return Math.abs(t.dot(e))*this.half.x+Math.abs(n.dot(e))*this.half.y+Math.abs(r.dot(e))*this.half.z}overlaps(e){let t=new C().subVectors(e.center,this.center),n=new C,r=n=>n.lengthSq()<1e-12?!1:(n.normalize(),Math.abs(t.dot(n))>this.radius(n)+e.radius(n));for(let e of this.axes)if(r(n.copy(e)))return!1;for(let t of e.axes)if(r(n.copy(t)))return!1;for(let t of this.axes)for(let i of e.axes)if(r(n.crossVectors(t,i)))return!1;return!0}raycast(e,t=1/0){let n=new C().subVectors(e.origin,this.center),r=new w,[i,a,o]=this.axes;return r.origin.set(i.dot(n),a.dot(n),o.dot(n)),r.dir.set(i.dot(e.dir),a.dot(e.dir),o.dot(e.dir)),T.fromCenter({x:0,y:0,z:0},this.half.x,this.half.y,this.half.z).raycast(r,t)}},D=(e,t,n)=>e.map(([r,i],a)=>{let o=e.length===1?.5:a/(e.length-1);return{id:r,net:i,pos:[t[0]+(n[0]-t[0])*o,t[1]+(n[1]-t[1])*o,t[2]+(n[2]-t[2])*o]}}),O=e=>[{shape:`box`,size:e,at:[0,e[1]/2,0],massFrac:1}],k=(e,t)=>[{shape:`cylinder`,radius:e,height:t,at:[0,t/2,0],massFrac:1}],A=({radius:e,height:t,...n})=>({...n,kind:`motor`,group:`motors`,size:[e*2,t,e*2],solids:k(e,t),pads:[{id:`PH`,net:`PHASE_IN`,pos:[0,.0025,e]}],bonds:[]}),ae=[A({id:`motor-1404-3800`,name:`1404 3800KV Micro`,summary:`Light 14 mm stator for 3 inch ducts on 3S or 4S.`,massG:9.4,kv:3800,windingResistanceOhm:.17,commutationInductanceH:74e-6,noLoadCurrentA:.55,maxCurrentA:14,rotorInertia:33e-8,motorTimeConstantS:.024,refPropInertia:5e-7,statorDiameterMm:14,statorHeightMm:4,hub:`T-mount 1.5`,minCells:2,maxCells:4,radius:.0089,height:.0135,bellColor:2977744}),A({id:`motor-2207-1950`,name:`2207 1950KV Freestyle`,summary:`The 6S freestyle standard: wide torque band, tolerant of aggressive propellers.`,massG:33.2,kv:1950,windingResistanceOhm:.062,commutationInductanceH:41e-6,noLoadCurrentA:1.3,maxCurrentA:45,rotorInertia:24e-7,motorTimeConstantS:.03,refPropInertia:35e-7,statorDiameterMm:22,statorHeightMm:7,hub:`M5`,minCells:4,maxCells:6,radius:.0138,height:.0195,bellColor:0xd8572a}),A({id:`motor-2306-2450`,name:`2306 2450KV Racing`,summary:`Short wide stator and high KV: fastest spool, made for 4S. Overheats ESCs on 6S.`,massG:31.4,kv:2450,windingResistanceOhm:.049,commutationInductanceH:12e-6,noLoadCurrentA:1.6,maxCurrentA:42,rotorInertia:21e-7,motorTimeConstantS:.025,refPropInertia:32e-7,statorDiameterMm:23,statorHeightMm:6,hub:`M5`,minCells:3,maxCells:5,radius:.0142,height:.0182,bellColor:0xc62f3b}),A({id:`motor-2807-1300`,name:`2807 1300KV Long-Range`,summary:`Large stator, low KV. Efficient with 7 inch propellers on 6S.`,massG:47.5,kv:1300,windingResistanceOhm:.056,commutationInductanceH:8e-5,noLoadCurrentA:1.1,maxCurrentA:50,rotorInertia:58e-7,motorTimeConstantS:.042,refPropInertia:14e-6,statorDiameterMm:28,statorHeightMm:7,hub:`M5`,minCells:4,maxCells:6,radius:.017,height:.0205,bellColor:5989488}),A({id:`motor-3115-900`,name:`3115 900KV Heavy-Lift`,summary:`Cinema-lifter torque for 8 inch propellers. Heavy and slow to spool.`,massG:112,kv:900,windingResistanceOhm:.037,commutationInductanceH:42e-6,noLoadCurrentA:1.4,maxCurrentA:62,rotorInertia:17e-6,motorTimeConstantS:.058,refPropInertia:3e-5,statorDiameterMm:31,statorHeightMm:15,hub:`M5`,minCells:4,maxCells:8,radius:.0188,height:.03,bellColor:0xb79a4a})],j=({diameterInch:e,...t})=>{let n=e*b;return{...t,kind:`prop`,group:`propellers`,diameterM:n,size:[n,.007,n],solids:k(n/Math.sqrt(6),.006),pads:[],bonds:[],inertia:t.massG/1e3*n*n*.62/12}},oe=[j({id:`prop-3x3x3`,name:`3x3x3 Ducted`,summary:`Square-tipped three blade made to run with a small duct gap.`,massG:2.1,diameterInch:3,pitchInch:3,bladeCount:3,thrustCoeff:.157,torqueCoeff:.0158,durabilityN:70,hub:`T-mount 1.5`,chord:[.0105,.0092],tip:`square`,color:3523542}),j({id:`prop-5x43x3`,name:`5x4.3x3 Freestyle Tri-blade`,summary:`The default freestyle propeller: strong grip, moderate current.`,massG:4.5,diameterInch:5,pitchInch:4.3,bladeCount:3,thrustCoeff:.205,torqueCoeff:.0211,durabilityN:120,hub:`M5`,chord:[.0125,.0088],tip:`swept`,color:0xe2552b}),j({id:`prop-5x51x2`,name:`5x5.1x2 High-Speed Bi-blade`,summary:`Two steep blades. Highest top speed, least low-speed grip.`,massG:3.6,diameterInch:5,pitchInch:5.1,bladeCount:2,thrustCoeff:.185,torqueCoeff:.0181,durabilityN:105,hub:`M5`,chord:[.0128,.0082],tip:`swept`,color:0xf1c232}),j({id:`prop-5x35x3`,name:`5x3.5x3 Smooth Cine`,summary:`Low pitch and thin tips: quiet, smooth, low current, modest top end.`,massG:4,diameterInch:5,pitchInch:3.5,bladeCount:3,thrustCoeff:.138,torqueCoeff:.0123,durabilityN:110,hub:`M5`,chord:[.0118,.007],tip:`rounded`,color:0xb9c4cf}),j({id:`prop-7x4x3`,name:`7x4x3 Efficiency`,summary:`Large slow disc for long-range cruise.`,massG:8.8,diameterInch:7,pitchInch:4,bladeCount:3,thrustCoeff:.191,torqueCoeff:.0171,durabilityN:150,hub:`M5`,chord:[.0165,.009],tip:`swept`,color:8030100}),j({id:`prop-8x45x3`,name:`8x4.5x3 Heavy-Lift`,summary:`Stiff glass-filled blades for payload work with 3115 class motors.`,massG:14.2,diameterInch:8,pitchInch:4.5,bladeCount:3,thrustCoeff:.212,torqueCoeff:.0193,durabilityN:210,hub:`M5`,chord:[.0195,.0112],tip:`rounded`,color:3949387})],se=[.0145,.0055,.032],ce=[.019,.0085,.04],le=e=>[{id:`VBAT+`,net:`VBAT`,pos:[-e[0]*.3,e[1]*.6,-e[2]/2]},{id:`GND`,net:`GND`,pos:[e[0]*.3,e[1]*.6,-e[2]/2]},{id:`S1`,net:`ESC_SIG`,pos:[0,e[1],-e[2]*.42]},{id:`OUT1`,net:`PHASE_OUT`,pos:[0,e[1]*.6,e[2]/2]}],ue=(e,t)=>[...D([[`S1`,`ESC_SIG`],[`S2`,`ESC_SIG`],[`S3`,`ESC_SIG`],[`S4`,`ESC_SIG`],[`CURR`,`CURR_OUT`],...t?[[`5V`,`5V`]]:[],[`VBAT_FC`,`VBAT`],[`GND_FC`,`GND`]],[-.0115,.0026,-e[2]/2+.002],[.0115,.0026,-e[2]/2+.002]),{id:`VBAT+`,net:`VBAT`,pos:[-.007,.0028,e[2]/2]},{id:`GND`,net:`GND`,pos:[.007,.0028,e[2]/2]},{id:`OUT1`,net:`PHASE_OUT`,pos:[e[0]/2,.0026,e[2]*.26]},{id:`OUT2`,net:`PHASE_OUT`,pos:[e[0]/2,.0026,-e[2]*.26]},{id:`OUT3`,net:`PHASE_OUT`,pos:[-e[0]/2,.0026,e[2]*.26]},{id:`OUT4`,net:`PHASE_OUT`,pos:[-e[0]/2,.0026,-e[2]*.26]}],M=(e,t)=>({supply:{pads:[`VBAT+`],gnd:[`GND`],minV:7,maxV:e*4.35,currentA:.04},bonds:t?[[`VBAT+`,`VBAT_FC`],[`GND`,`GND_FC`]]:[]}),de=[.04,.006,.044],et=[{kind:`esc`,group:`escs`,id:`esc-35a-arm`,name:`35A Individual Single-Arm ESC`,summary:`One per arm. PWM input: slower response and no RPM telemetry.`,massG:6.2,size:se,solids:O(se),pads:le(se),...M(4,!1),channels:1,continuousCurrentA:35,burstCurrentA:42,onResistanceOhm:.0052,thermalMass:5.2,coolingCoeff:.091,protocol:`PWM`,maxCells:4,pattern:`arm`,hasCurrentSensor:!1},{kind:`esc`,group:`escs`,id:`esc-60a-arm`,name:`60A High-Current Single ESC`,summary:`Heatsinked single ESC with DShot600 and RPM telemetry. The usual choice for hexacopters.`,massG:14.5,size:ce,solids:O(ce),pads:le(ce),...M(8,!1),channels:1,continuousCurrentA:60,burstCurrentA:75,onResistanceOhm:.0026,thermalMass:13,coolingCoeff:.134,protocol:`DShot600`,maxCells:8,pattern:`arm`,hasCurrentSensor:!1},{kind:`esc`,group:`escs`,id:`esc-45a-4in1`,name:`45A 4-in-1 Stack ESC`,summary:`Four channels on one board with current sensor and a 5 V / 2 A regulator.`,massG:14.8,size:de,solids:O(de),pads:ue(de,!0),...M(6,!0),regulators:[{inPads:[`VBAT+`],gnd:[`GND`],outPads:[`5V`],volts:5,dropoutV:1.2}],channels:4,continuousCurrentA:45,burstCurrentA:55,onResistanceOhm:.0038,thermalMass:6.4,coolingCoeff:.11,protocol:`DShot600`,maxCells:6,pattern:`30.5x30.5`,hasCurrentSensor:!0},{kind:`esc`,group:`escs`,id:`esc-65a-4in1`,name:`65A 4-in-1 Pro HV ESC`,summary:`Up to 8S with a heat spreader. No regulator: the flight controller needs its own.`,massG:23.5,size:[.043,.0078,.049],solids:O([.043,.0078,.049]),pads:ue([.043,.0078,.049],!1),...M(8,!0),channels:4,continuousCurrentA:65,burstCurrentA:80,onResistanceOhm:.0023,thermalMass:12.5,coolingCoeff:.139,protocol:`DShot600`,maxCells:8,pattern:`30.5x30.5`,hasCurrentSensor:!0}],tt=[.036,.0078,.036],nt=.0158,rt=.0112,N=.0019,it=(e,t,n,r)=>[...D(e,[-.0112,N,-.0158],[rt,N,-.0158]),...D(t,[nt,N,-.0112],[nt,N,rt]),...D(n,[rt,N,nt],[-.0112,N,nt]),...D(r,[-.0158,N,rt],[-.0158,N,-.0112])],at=e=>Array.from({length:e},(e,t)=>[`M${t+1}`,`MOTOR_OUT`]),P=e=>[[`TX${e}`,`UART_TX`],[`RX${e}`,`UART_RX`]],ot={kind:`fc`,group:`controllers`,size:tt,solids:O(tt)},st=[{...ot,id:`fc-f405`,name:`F405 Core FC`,model:`F405`,massG:6.4,summary:`One IMU, four motor pins, three UARTs. No I²C, no OSD chip and no regulator: feed it 5 V.`,pads:it([...at(4),[`CURR`,`CURR_IN`],[`VBAT`,`VBAT`],[`GND`,`GND`]],[[`5V`,`5V`],[`GND_B`,`GND`],...P(1),...P(2)],[...P(3),[`LED`,`LED_OUT`],[`BUZ`,`BUZ_OUT`],[`S1`,`PWM_OUT`],[`5V_B`,`5V`],[`GND_C`,`GND`]],[]),bonds:[[`GND`,`GND_B`,`GND_C`],[`5V`,`5V_B`]],supply:{pads:[`5V`],gnd:[`GND`],minV:4.4,maxV:5.6,currentA:.18},loopHz:500,motorPins:4,uarts:3,hasI2c:!1,hasSpi:!1,hasOsd:!1,hasBaro:!1,imuCount:1,gyroNoise:.012,accelNoise:.16,watchdogMs:4,pattern:`30.5x30.5`},{...ot,id:`fc-f722`,name:`F722 Pro FC`,model:`F722`,massG:8.6,summary:`Dual IMU, barometer, six motor pins, five UARTs, I²C and an analog OSD chip.`,pads:it([...at(6),[`CURR`,`CURR_IN`],[`VBAT`,`VBAT`],[`GND`,`GND`]],[[`5V`,`5V`],[`GND_B`,`GND`],...P(1),...P(2),...P(3)],[...P(4),...P(5),[`LED`,`LED_OUT`],[`BUZ`,`BUZ_OUT`],[`S1`,`PWM_OUT`],[`S2`,`PWM_OUT`]],[[`SDA`,`SDA`],[`SCL`,`SCL`],[`VIN`,`VID_IN`],[`VOUT`,`VID_OUT`],[`5V_B`,`5V`],[`GND_C`,`GND`]]),bonds:[[`GND`,`GND_B`,`GND_C`],[`5V`,`5V_B`]],regulators:[{inPads:[`VBAT`],gnd:[`GND`],outPads:[`5V`],volts:5,dropoutV:1.1}],supply:{pads:[`5V`],gnd:[`GND`],minV:4.4,maxV:5.6,currentA:.24},loopHz:500,motorPins:6,uarts:5,hasI2c:!0,hasSpi:!1,hasOsd:!0,hasBaro:!0,imuCount:2,gyroNoise:.0075,accelNoise:.1,watchdogMs:6,pattern:`30.5x30.5`},{...ot,id:`fc-h743`,name:`H743 Autonomy FC`,model:`H743`,massG:10.2,summary:`1 kHz loop, dual low-noise IMU, dual barometer, eight motor pins, six UARTs, I²C, SPI and a large compute budget.`,pads:it([...at(8),[`CURR`,`CURR_IN`],[`VBAT`,`VBAT`],[`GND`,`GND`]],[[`5V`,`5V`],[`GND_B`,`GND`],...P(1),...P(2),...P(3)],[...P(4),...P(5),...P(6),[`LED`,`LED_OUT`],[`BUZ`,`BUZ_OUT`]],[[`SDA`,`SDA`],[`SCL`,`SCL`],[`SPI`,`SPI`],[`VIN`,`VID_IN`],[`VOUT`,`VID_OUT`],[`S1`,`PWM_OUT`],[`S2`,`PWM_OUT`],[`5V_B`,`5V`],[`GND_C`,`GND`]]),bonds:[[`GND`,`GND_B`,`GND_C`],[`5V`,`5V_B`]],regulators:[{inPads:[`VBAT`],gnd:[`GND`],outPads:[`5V`],volts:5,dropoutV:1.1}],supply:{pads:[`5V`],gnd:[`GND`],minV:4.4,maxV:5.6,currentA:.38},loopHz:1e3,motorPins:8,uarts:6,hasI2c:!0,hasSpi:!0,hasOsd:!0,hasBaro:!0,imuCount:2,gyroNoise:.0045,accelNoise:.06,watchdogMs:12,pattern:`30.5x30.5`}],ct=[.038,.0042,.038],lt=e=>[0,1,2].flatMap(t=>[[`V${e+t}`,`VBAT`],[`G${e+t}`,`GND`]]),ut=[{kind:`pdb`,group:`power`,id:`pdb-filtered`,name:`Filtered PDB (5V/12V BEC + Current Sensor)`,massG:9.6,summary:`Six battery outputs, clean 5 V and 12 V rails and a 200 A current sensor.`,size:ct,solids:O(ct),pads:[...D([[`5V`,`5V`],[`G5V`,`GND`],[`12V`,`12V`],[`G12V`,`GND`],[`CURR`,`CURR_OUT`]],[-.0112,N,-.0168],[.0112,N,-.0168]),...D(lt(1),[-.0168,N,-.0112],[-.0168,N,.0112]),...D(lt(4),[.0168,N,-.0112],[.0168,N,.0112]),{id:`BAT+`,net:`VBAT`,pos:[-.006,N,.0172]},{id:`BAT-`,net:`GND`,pos:[.006,N,.0172]}],bonds:[[`BAT+`,`V1`,`V2`,`V3`,`V4`,`V5`,`V6`],[`BAT-`,`G1`,`G2`,`G3`,`G4`,`G5`,`G6`,`G5V`,`G12V`]],regulators:[{inPads:[`BAT+`],gnd:[`BAT-`],outPads:[`5V`],volts:5,dropoutV:1},{inPads:[`BAT+`],gnd:[`BAT-`],outPads:[`12V`],volts:12,dropoutV:.6}],supply:{pads:[`BAT+`],gnd:[`BAT-`],minV:7,maxV:36,currentA:.02},maxCurrentA:200,pattern:`30.5x30.5`}],dt={pads:[`5V`],gnd:[`GND`],minV:4.4,maxV:8.6,currentA:.09},en=[[`5V`,`5V`],[`GND`,`GND`],[`TX`,`UART_TX`],[`RX`,`UART_RX`]],tn=[{kind:`rx`,group:`power`,id:`rx-elrs-24`,name:`ELRS 2.4GHz Low-Latency RX`,massG:1.3,link:`ELRS`,summary:`4 ms link latency. Loses more signal behind concrete than 915 MHz.`,size:[.011,.003,.018],solids:O([.011,.003,.018]),pads:D(en,[-.0042,.0018,-.0082],[.0042,.0018,-.0082]),bonds:[],supply:dt,latencyMs:4,rangeM:2600,obstructionLoss:.42},{kind:`rx`,group:`power`,id:`rx-crossfire-915`,name:`TBS Crossfire 915MHz Long-Range RX`,massG:3.1,link:`CRSF`,summary:`18 ms link latency, but the long wavelength bends around buildings.`,size:[.0135,.004,.0225],solids:O([.0135,.004,.0225]),pads:D(en,[-.005,.0022,-.0104],[.005,.0022,-.0104]),bonds:[],supply:dt,latencyMs:18,rangeM:9e3,obstructionLoss:.15}],nn=([e,t,n])=>[n>.12?e*.3:0,t*.62,n/2+.0175],F=e=>{let[t,n,r]=nn(e.size);return{...e,kind:`battery`,group:`batteries`,solids:O(e.size),pads:[{id:`BAT+`,net:`VBAT`,pos:[t-.0036,n,r]},{id:`BAT-`,net:`GND`,pos:[t+.0036,n,r]}],bonds:[]}},rn=[F({id:`bat-3s-1500`,name:`3S 11.1V 1500mAh 75C LiPo`,summary:`Light and mild. Good for micro ducts, short on punch.`,massG:132,chemistry:`LiPo`,cells:3,nominalV:11.1,capacityMah:1500,cRating:75,internalResistanceOhm:.0165,size:[.035,.0235,.074],labelColor:3110080}),F({id:`bat-4s-1550`,name:`4S 14.8V 1550mAh 100C LiPo`,summary:`Classic 5 inch pack and the upper limit for the 3 inch ducted frame.`,massG:184,chemistry:`LiPo`,cells:4,nominalV:14.8,capacityMah:1550,cRating:100,internalResistanceOhm:.0148,size:[.037,.0315,.076],labelColor:0xd0452f}),F({id:`bat-6s-1300`,name:`6S 22.2V 1300mAh 120C Racing LiPo`,summary:`High voltage and very low resistance: barely sags on a punch-out.`,massG:214,chemistry:`LiPo`,cells:6,nominalV:22.2,capacityMah:1300,cRating:120,internalResistanceOhm:.0192,size:[.038,.0455,.077],labelColor:0xe0a21b}),F({id:`bat-6s-4000-liion`,name:`6S 21.6V 4000mAh Li-Ion Endurance`,summary:`21700 cells. Long hover time, deep sag above 35 A.`,massG:438,chemistry:`LiIon`,cells:6,nominalV:21.6,capacityMah:4e3,cRating:11,internalResistanceOhm:.082,size:[.0645,.0225,.146],labelColor:4169067}),F({id:`bat-6s-6000`,name:`6S 22.2V 6000mAh Heavy-Lift`,summary:`Brick for heavy-lift frames. Large mass far above the arms.`,massG:792,chemistry:`LiPo`,cells:6,nominalV:22.2,capacityMah:6e3,cRating:45,internalResistanceOhm:.0105,size:[.049,.055,.156],labelColor:8084405})],I={pads:[`5V`],gnd:[`GND`],minV:4.3,maxV:5.7,currentA:.05},L=[[`5V`,`5V`],[`GND`,`GND`]],an=[[`SDA`,`SDA`],[`SCL`,`SCL`]],on=[[`TX`,`UART_TX`],[`RX`,`UART_RX`]],sn=[{kind:`gps`,group:`navigation`,id:`gps-m10`,name:`M10 GPS + QMC5883L Compass Mast`,massG:11.5,summary:`Mast keeps the compass away from battery wires. Position degrades between tall buildings.`,size:[.021,.07,.021],solids:[{shape:`cylinder`,radius:.002,height:.06,at:[0,.03,0],massFrac:.22},{shape:`box`,size:[.021,.0085,.021],at:[0,.065,0],massFrac:.78}],pads:D([...L,...on,...an],[-.0075,.002,.006],[.0075,.002,.006]),bonds:[],supply:I,rateHz:10,latencyS:.12,openSkySigmaM:.35},{kind:`baro`,group:`navigation`,id:`baro-dps368`,name:`External High-Precision Barometer`,massG:1.2,summary:`Foam-covered DPS368 on I²C, a quarter of the noise of the on-board sensors.`,size:[.0125,.0042,.0125],solids:O([.0125,.0042,.0125]),pads:D([...L,...an],[-.0045,.0014,.0052],[.0045,.0014,.0052]),bonds:[],supply:{...I,currentA:.003},noiseM:.03},{kind:`flow`,group:`navigation`,id:`flow-pmw3901`,name:`PMW3901 Optical Flow + Downward ToF Rangefinder`,massG:2.9,summary:`Measures ground motion and height near the ground. UART, or SPI on the H743.`,size:[.019,.0072,.029],solids:O([.019,.0072,.029]),pads:D([...L,[`TX`,`UART_TX`],[`SPI`,`SPI`]],[-.006,.0016,.0128],[.006,.0016,.0128]),bonds:[],supply:I,maxFlowHeightM:14,maxRangeM:8},{kind:`lidar`,group:`navigation`,id:`lidar-ss360`,name:`360° Solid-State 3D LiDAR Scanner`,massG:79,summary:`Configurable ray grid over 360° in five elevation rings, 60 m range, 20 scans per second.`,size:[.052,.047,.052],solids:k(.026,.047),pads:D([[`VBAT`,`VBAT`],[`GND`,`GND`],...on],[-.009,.004,.0262],[.009,.004,.0262]),bonds:[],supply:{pads:[`VBAT`],gnd:[`GND`],minV:8.5,maxV:27,currentA:.42},maxRangeM:60,rangeNoiseM:.03,scanHz:20,azimuthOptions:[24,36,48,72],elevationsDeg:[-30,-12,0,12,30]},{kind:`sonar`,group:`navigation`,id:`sonar-quad`,name:`4-Way Ultrasonic Proximity Array`,massG:26,summary:`Four short-range sonars on I²C: front, right, back and left up to 4.5 m.`,size:[.05,.016,.05],solids:O([.05,.016,.05]),pads:D([...L,...an],[-.0045,.0026,.012],[.0045,.0026,.012]),bonds:[],supply:I,maxRangeM:4.5}],cn=[.019,.0198,.021],ln=[.0225,.0225,.027],un=[{kind:`camera`,group:`imaging`,id:`cam-analog`,name:`Analog Low-Latency FPV Camera`,massG:5.8,summary:`4 ms glass to glass. Noisy picture that breaks up instead of freezing.`,size:cn,solids:O(cn),pads:D([...L,[`VID`,`VID_OUT`]],[-.004,.009,.0105],[.004,.009,.0105]),bonds:[],supply:{...I,maxV:17,currentA:.12},fovDeg:118,latencyMs:4,analog:!0,gimbal:!1,maxTiltDeg:60},{kind:`camera`,group:`imaging`,id:`cam-4k`,name:`4K Wide-Angle Digital FPV Camera`,massG:19.5,summary:`Clean wide image at 28 ms latency. Needs battery voltage.`,size:ln,solids:O(ln),pads:D([[`VBAT`,`VBAT`],[`GND`,`GND`],[`VID`,`VID_OUT`]],[-.005,.01,.0135],[.005,.01,.0135]),bonds:[],supply:{pads:[`VBAT`],gnd:[`GND`],minV:7.4,maxV:27,currentA:.35},fovDeg:104,latencyMs:28,analog:!1,gimbal:!1,maxTiltDeg:60},{kind:`camera`,group:`imaging`,id:`cam-gimbal`,name:`2-Axis Motorized Gimbal Camera`,massG:64,summary:`Pitch and roll stabilised camera steered by api.setGimbal(). Runs from 12 V or battery.`,size:[.044,.05,.05],solids:[{shape:`box`,size:[.036,.012,.03],at:[0,.006,.006],massFrac:.35},{shape:`sphere`,radius:.0165,at:[0,.022,-.012],massFrac:.65}],pads:D([[`VBAT`,`VBAT`],[`GND`,`GND`],[`VID`,`VID_OUT`],[`GIM`,`PWM_IN`]],[-.006,.006,.0212],[.006,.006,.0212]),bonds:[],supply:{pads:[`VBAT`],gnd:[`GND`],minV:10.5,maxV:27,currentA:.3},fovDeg:78,latencyMs:35,analog:!1,gimbal:!0,maxTiltDeg:0},{kind:`vtx`,group:`imaging`,id:`vtx-1w`,name:`VTX 25–1000mW`,massG:9.2,summary:`Adjustable 5.8 GHz transmitter. Without an antenna the output stage overheats.`,size:[.03,.0058,.03],solids:O([.03,.0058,.03]),pads:[...D([[`VBAT`,`VBAT`],[`GND`,`GND`],[`VID`,`VID_IN`]],[-.006,.0022,-.0136],[.006,.0022,-.0136]),{id:`RF`,net:`RF`,pos:[0,.003,.0142]}],bonds:[],supply:{pads:[`VBAT`],gnd:[`GND`],minV:7,maxV:27,currentA:.32},powerLevelsMw:[25,200,500,1e3]},{kind:`antenna`,group:`imaging`,id:`ant-pagoda`,name:`RHCP Pagoda Antenna`,massG:6.1,style:`pagoda`,gainDbi:1.9,summary:`Circular polarisation rejects reflections off buildings. Tall and fragile.`,size:[.021,.064,.021],solids:[{shape:`cylinder`,radius:.0016,height:.052,at:[0,.026,0],massFrac:.45},{shape:`cylinder`,radius:.0105,height:.011,at:[0,.057,0],massFrac:.55}],pads:[{id:`RF`,net:`RF`,pos:[0,.001,0]}],bonds:[]},{kind:`antenna`,group:`imaging`,id:`ant-stubby`,name:`Stubby Whip Antenna`,massG:2.1,style:`stubby`,gainDbi:.6,summary:`Short and crash proof, with weaker range.`,size:[.0085,.029,.0085],solids:k(.0042,.029),pads:[{id:`RF`,net:`RF`,pos:[0,.001,0]}],bonds:[]}],dn=[{kind:`cargo`,group:`payload`,id:`cargo-magnet`,name:`Electromagnetic Cargo Drop Pod`,massG:438,payloadMassG:400,summary:`Holds a 400 g parcel under the belly. api.releasePayload() lets it go and shifts the centre of mass.`,size:[.078,.068,.098],solids:[{shape:`box`,size:[.046,.013,.05],at:[0,.0065,0],massFrac:38/438},{shape:`box`,size:[.078,.055,.098],at:[0,.0405,0],massFrac:400/438}],pads:D([...L,[`REL`,`PWM_IN`]],[-.006,.006,.0252],[.006,.006,.0252]),bonds:[],supply:{...I,currentA:.25}},{kind:`led`,group:`payload`,id:`led-rgb`,name:`Programmable RGB Status LED Strip`,massG:3.8,leds:8,summary:`Eight WS2812 LEDs driven by api.setLed().`,size:[.052,.0028,.0085],solids:O([.052,.0028,.0085]),pads:D([...L,[`DIN`,`LED_IN`]],[-.024,.0018,0],[-.016,.0018,0]),bonds:[],supply:{...I,currentA:.2}},{kind:`buzzer`,group:`payload`,id:`buzzer-piezo`,name:`Lost-Model Piezo Buzzer`,massG:2.4,summary:`100 dB beeper. Sounds on low voltage, lost link and from api.setBuzzer().`,size:[.0095,.0072,.0095],solids:k(.0047,.0072),pads:D([[`5V`,`5V`],[`BZ-`,`BUZ_IN`]],[-.002,5e-4,.0046],[.002,5e-4,.0046]),bonds:[]}],er=[...g,...ae,...oe,...et,...st,...ut,...tn,...rn,...sn,...un,...dn],tr=[{id:`frames`,label:`Frames`},{id:`motors`,label:`Motors`},{id:`propellers`,label:`Propellers`},{id:`escs`,label:`ESCs`},{id:`controllers`,label:`Flight controllers`},{id:`power`,label:`Power & receivers`},{id:`batteries`,label:`Batteries`},{id:`navigation`,label:`Navigation & sensing`},{id:`imaging`,label:`FPV & imaging`},{id:`payload`,label:`Payload & utility`}],nr=new Map(er.map(e=>[e.id,e]));if(nr.size!==er.length)throw Error(`Duplicate component id in the catalog`);var rr=e=>nr.get(e),R=e=>{let t=nr.get(e);if(!t)throw Error(`Unknown component "${e}"`);return t},ir=(e,t)=>{let n=R(e);if(n.kind!==t)throw Error(`Component "${e}" is a ${n.kind}, expected ${t}`);return n},z=e=>ir(e,`frame`),ar=.05,B=e=>`${e.part}.${e.pad}`,or=(e,t)=>{let n=B(e),r=B(t);return n<r?`${n}~${r}`:`${r}~${n}`},sr=(e,t)=>({id:or(e,t),a:e,b:t}),cr=(e,t=`Untitled build`)=>({version:1,name:t,frameId:e,parts:[],wires:[]}),lr=(e,t)=>e.parts.find(e=>e.socketId===t),ur=(e,t)=>{let n=e.sockets.find(e=>e.id===t);if(!n)throw Error(`Frame "${e.id}" has no socket "${t}"`);return n},dr=[`CW`,`CCW`,`CCW`,`CW`],ei=[`CW`,`CW`,`CCW`,`CCW`,`CCW`,`CW`],ti=(e,t)=>(e.layout===`quad`?dr:ei)[t-1]??`CW`,ni=(e,t,n)=>{let r=z(e.frameId),i=n.motorIndex??1;switch(t.kind){case`motor`:return{spin:ti(r,i)};case`prop`:return{hand:lr(e,`motor:${i}`)?.config.spin??ti(r,i)};case`fc`:return{yawDeg:0};case`battery`:case`cargo`:return{slideM:0};case`camera`:return t.gimbal?{}:{tiltDeg:25};case`vtx`:return{vtxPowerMw:200};case`lidar`:return{lidarAzimuths:48};default:return{}}},V=(e,t)=>{let n=e.find(e=>e.socketId===t.part);return n!==void 0&&R(n.componentId).pads.some(e=>e.id===t.pad)},ri=e=>{let t=e.wires.filter(t=>V(e.parts,t.a)&&V(e.parts,t.b));return t.length===e.wires.length?e:{...e,wires:t}},H=(e,t,n,r)=>{let i=R(t),a=ur(z(e.frameId),n);if(i.kind!==a.accepts)throw Error(`Socket "${n}" takes a ${a.accepts}, not a ${i.kind}`);let o=lr(e,n),s={socketId:n,componentId:t,config:{...ni(e,i,a),...o?.config,...r}},c=o?e.parts.map(e=>e===o?s:e):[...e.parts,s];return ri({...e,parts:c})},ii=(e,t)=>{let n=new Set([t]);return t.startsWith(`motor:`)&&n.add(t.replace(`motor:`,`prop:`)),{...e,parts:e.parts.filter(e=>!n.has(e.socketId)),wires:e.wires.filter(e=>!n.has(e.a.part)&&!n.has(e.b.part))}},ai=(e,t,n)=>{let r={...n};return r.slideM!==void 0&&(r.slideM=x(r.slideM,-.05,ar)),r.tiltDeg!==void 0&&(r.tiltDeg=x(r.tiltDeg,0,60)),{...e,parts:e.parts.map(e=>e.socketId===t?{...e,config:{...e.config,...r}}:e)}},oi=(e,t)=>{let n=z(t),r=new Set(n.sockets.map(e=>e.id));return ri({...e,frameId:t,parts:e.parts.filter(e=>r.has(e.socketId))})},si=(e,t,n)=>{if(B(t)===B(n)||!V(e.parts,t)||!V(e.parts,n))return e;let r=sr(t,n);return e.wires.some(e=>e.id===r.id)?e:{...e,wires:[...e.wires,r]}},ci=(e,t)=>({...e,wires:e.wires.filter(e=>e.id!==t)}),li=(e,t,n,r)=>{let i=e.wires.find(e=>e.id===t);if(!i)return e;let a=n===`a`?i.b:i.a;return si(ci(e,t),a,r)},U=e=>typeof e==`object`&&!!e&&!Array.isArray(e),ui={slideM:`rail position`,yawDeg:`mounting angle`,tiltDeg:`tilt`,spin:`motor direction`,hand:`propeller type`,vtxPowerMw:`transmit power`,lidarAzimuths:`beam count`},di=(e,t)=>{let n={};if(!U(e))return n;let r=t=>typeof e[t]==`number`&&Number.isFinite(e[t])?e[t]:void 0,i=r(`slideM`);i!==void 0&&(n.slideM=x(i,-.05,ar));let a=r(`yawDeg`);(a===0||a===90||a===180||a===270)&&(n.yawDeg=a);let o=r(`tiltDeg`);o!==void 0&&(n.tiltDeg=x(o,0,60)),(e.spin===`CW`||e.spin===`CCW`)&&(n.spin=e.spin),(e.hand===`CW`||e.hand===`CCW`)&&(n.hand=e.hand);let s=r(`vtxPowerMw`);s!==void 0&&(n.vtxPowerMw=x(s,25,1e3));let c=r(`lidarAzimuths`);c!==void 0&&(n.lidarAzimuths=Math.round(x(c,24,72)));for(let r of Object.keys(ui))e[r]!==void 0&&e[r]!==n[r]&&t(ui[r]);return n},ea=e=>{let t;try{t=JSON.parse(e)}catch{return{build:null,problems:[`The file is not valid JSON.`]}}if(!U(t)||t.version!==1||typeof t.frameId!=`string`||!Array.isArray(t.parts)||!Array.isArray(t.wires))return{build:null,problems:[`The file is not an AEROFORGE build (version 1).`]};let n=rr(t.frameId);if(n?.kind!==`frame`)return{build:null,problems:[`Unknown frame "${t.frameId}".`]};let r=[],i=[];for(let e of t.parts){if(!U(e)||typeof e.socketId!=`string`||typeof e.componentId!=`string`){r.push(`Skipped a malformed part entry.`);continue}let t=rr(e.componentId),a=n.sockets.find(t=>t.id===e.socketId);!t||!a||t.kind!==a.accepts||i.some(t=>t.socketId===e.socketId)?r.push(`Skipped "${e.componentId}" in socket "${e.socketId}".`):i.push({socketId:e.socketId,componentId:e.componentId,config:di(e.config,e=>r.push(`Corrected the ${e} of "${a.label}".`))})}let a={version:1,name:``,frameId:t.frameId,parts:i,wires:[]};for(let e of i)e.config={...ni(a,R(e.componentId),ur(n,e.socketId)),...e.config};let o=e=>U(e)&&typeof e.part==`string`&&typeof e.pad==`string`?{part:e.part,pad:e.pad}:null,s=new Map;for(let e of t.wires){let t=U(e)?o(e.a):null,n=U(e)?o(e.b):null;if(!t||!n||!V(i,t)||!V(i,n)||B(t)===B(n)){r.push(`Skipped a wire whose pads do not exist.`);continue}let a=sr(t,n);s.set(a.id,a)}return{build:{version:1,name:typeof t.name==`string`&&t.name.trim()?t.name.slice(0,80):`Imported build`,frameId:t.frameId,parts:i,wires:[...s.values()]},problems:r}},ta=e=>{let t=new Map(e.parts.map(e=>[e.socketId,R(e.componentId)])),n=e=>t.has(e),r=(e,n)=>t.get(e)?.pads.some(e=>e.id===n)??!1,i=new Map,a=(e,t,n,a)=>{if(!r(e,t)||!r(n,a))return;let o=sr({part:e,pad:t},{part:n,pad:a});i.set(o.id,o)},o=z(e.frameId).arms.length,s=Array.from({length:o},(e,t)=>`esc:${t+1}`).filter(n),c=n(`esc:stack`),l=n(`pdb`)?[1,2,3,4,5,6].map(e=>[`pdb`,`V${e}`,`G${e}`]):c?[[`esc:stack`,`VBAT_FC`,`GND_FC`]]:[[`battery`,`BAT+`,`BAT-`]],u=0,d=(e,t,n)=>{let r=l[u++%l.length];a(r[0],r[1],e,t),a(r[0],r[2],e,n)};n(`pdb`)?(a(`battery`,`BAT+`,`pdb`,`BAT+`),a(`battery`,`BAT-`,`pdb`,`BAT-`),c&&d(`esc:stack`,`VBAT+`,`GND`)):c&&(a(`battery`,`BAT+`,`esc:stack`,`VBAT+`),a(`battery`,`BAT-`,`esc:stack`,`GND`));for(let e of s)d(e,`VBAT+`,`GND`);let f=1;for(let e=1;e<=o;e++){let t=n(`esc:${e}`),r=t?`esc:${e}`:`esc:stack`,i=t?1:f++;a(`fc`,`M${e}`,r,`S${i}`),a(r,`OUT${i}`,`motor:${e}`,`PH`)}let p=t.get(`fc`);if(!p)return{...e,wires:[...i.values()]};let m=(p.regulators?.length??0)>0,h=n(`pdb`)?[`pdb`,`V6`,`G6`]:l[0];a(h[0],h[1],`fc`,`VBAT`),a(h[0],h[2],`fc`,`GND`),m||(n(`pdb`)?a(`pdb`,`5V`,`fc`,`5V`):a(`esc:stack`,`5V`,`fc`,`5V`)),r(`esc:stack`,`CURR`)?a(`esc:stack`,`CURR`,`fc`,`CURR`):a(`pdb`,`CURR`,`fc`,`CURR`);let g=[[`fc`,`5V`,`GND_B`],[`fc`,`5V_B`,`GND_C`]],ee=0,_=e=>{let t=g[ee++%g.length];a(t[0],t[1],e,`5V`),a(t[0],t[2],e,`GND`)},v=1,y=e=>{v>p.uarts||(a(e,`TX`,`fc`,`RX${v}`),a(e,`RX`,`fc`,`TX${v}`),v++)};n(`rx`)&&(_(`rx`),y(`rx`)),n(`gps`)&&(_(`gps`),y(`gps`),a(`gps`,`SDA`,`fc`,`SDA`),a(`gps`,`SCL`,`fc`,`SCL`)),n(`lidar`)&&(n(`pdb`)?(a(`pdb`,`12V`,`lidar`,`VBAT`),a(`pdb`,`G12V`,`lidar`,`GND`)):d(`lidar`,`VBAT`,`GND`),y(`lidar`)),n(`flow`)&&(_(`flow`),p.hasSpi?a(`flow`,`SPI`,`fc`,`SPI`):y(`flow`));for(let e of[`baro`,`sonar`])n(e)&&(_(e),a(e,`SDA`,`fc`,`SDA`),a(e,`SCL`,`fc`,`SCL`));return n(`camera`)&&(r(`camera`,`5V`)?_(`camera`):d(`camera`,`VBAT`,`GND`)),n(`vtx`)&&(d(`vtx`,`VBAT`,`GND`),a(`vtx`,`RF`,`antenna`,`RF`)),p.hasOsd?(a(`camera`,`VID`,`fc`,`VIN`),a(`fc`,`VOUT`,`vtx`,`VID`)):a(`camera`,`VID`,`vtx`,`VID`),n(`cargo`)&&(_(`cargo`),a(`fc`,`S1`,`cargo`,`REL`)),a(`fc`,n(`cargo`)?`S2`:`S1`,`camera`,`GIM`),n(`led`)&&(_(`led`),a(`fc`,`LED`,`led`,`DIN`)),n(`buzzer`)&&(a(`fc`,`5V_B`,`buzzer`,`5V`),a(`fc`,`BUZ`,`buzzer`,`BZ-`)),{...e,wires:[...i.values()]}},na=(e,t,n,r,i,a)=>{let o=cr(t,e);for(let e=1;e<=z(t).arms.length;e++)o=H(o,n,`motor:${e}`),o=H(o,r,`prop:${e}`),i&&(o=H(o,i,`esc:${e}`));for(let[e,t,n]of a)o=H(o,t,e,n);return ta(o)},ra=[{id:`freestyle-5`,name:`5" Freestyle Quad`,blurb:`Balanced 6S freestyle rig with GPS rescue`,build:na(`5" Freestyle Quad`,`frame-5-truex`,`motor-2207-1950`,`prop-5x43x3`,null,[[`esc:stack`,`esc-45a-4in1`],[`fc`,`fc-f722`],[`rx`,`rx-elrs-24`],[`battery`,`bat-6s-1300`,{slideM:-.004}],[`camera`,`cam-analog`,{tiltDeg:25}],[`vtx`,`vtx-1w`,{vtxPowerMw:500}],[`antenna`,`ant-stubby`],[`gps`,`gps-m10`],[`led`,`led-rgb`],[`buzzer`,`buzzer-piezo`]])},{id:`cinewhoop-3`,name:`3" Cinewhoop`,blurb:`Ducted, forgiving, happy close to walls`,build:na(`3" Cinewhoop`,`frame-3-cinewhoop`,`motor-1404-3800`,`prop-3x3x3`,null,[[`esc:stack`,`esc-45a-4in1`],[`fc`,`fc-f722`],[`rx`,`rx-elrs-24`],[`battery`,`bat-4s-1550`],[`camera`,`cam-4k`,{tiltDeg:12}],[`vtx`,`vtx-1w`,{vtxPowerMw:200}],[`antenna`,`ant-stubby`],[`flow`,`flow-pmw3901`],[`buzzer`,`buzzer-piezo`]])},{id:`lidar-delivery-7`,name:`7" Autonomous LiDAR Delivery`,blurb:`H743, 3D LiDAR, flow, GPS and a 400 g parcel`,build:na(`7" Autonomous LiDAR Delivery`,`frame-7-hframe`,`motor-2807-1300`,`prop-7x4x3`,null,[[`pdb`,`pdb-filtered`],[`esc:stack`,`esc-65a-4in1`],[`fc`,`fc-h743`],[`rx`,`rx-crossfire-915`],[`battery`,`bat-6s-6000`,{slideM:.0035}],[`camera`,`cam-4k`,{tiltDeg:5}],[`vtx`,`vtx-1w`,{vtxPowerMw:1e3}],[`antenna`,`ant-pagoda`],[`gps`,`gps-m10`],[`baro`,`baro-dps368`],[`flow`,`flow-pmw3901`],[`lidar`,`lidar-ss360`],[`cargo`,`cargo-magnet`],[`led`,`led-rgb`],[`buzzer`,`buzzer-piezo`]])},{id:`hex-8`,name:`8" Redundant Hexacopter`,blurb:`Six motors, RPM telemetry, survives a motor-out`,build:na(`8" Redundant Hexacopter`,`frame-8-hex`,`motor-3115-900`,`prop-8x45x3`,`esc-60a-arm`,[[`pdb`,`pdb-filtered`],[`fc`,`fc-h743`],[`rx`,`rx-crossfire-915`],[`battery`,`bat-6s-6000`],[`camera`,`cam-gimbal`],[`vtx`,`vtx-1w`,{vtxPowerMw:1e3}],[`antenna`,`ant-pagoda`],[`gps`,`gps-m10`],[`baro`,`baro-dps368`],[`flow`,`flow-pmw3901`],[`led`,`led-rgb`],[`buzzer`,`buzzer-piezo`]])}],ia=e=>{let t=ra.find(t=>t.id===e);if(!t)throw Error(`Unknown preset "${e}"`);return t},aa=`aeroforge.build`,oa=900,sa=()=>{try{let e=localStorage.getItem(aa),{build:t}=e?ea(e):{build:null};if(t)return t}catch{}return ia(`freestyle-5`).build},W={key:``,at:0},ca=r()(e=>({build:sa(),past:[],future:[],edit:(t,n)=>e(e=>{let r=t(e.build);if(r===e.build)return e;let i=performance.now(),a=n!==void 0&&n===W.key&&i-W.at<oa&&e.past.length>0;return W={key:n??``,at:i},{build:r,past:a?e.past:[...e.past.slice(-99),e.build],future:[]}}),undo:()=>e(e=>{let t=e.past.at(-1);return W={key:``,at:0},t?{build:t,past:e.past.slice(0,-1),future:[e.build,...e.future]}:e}),redo:()=>e(e=>{let[t,...n]=e.future;return W={key:``,at:0},t?{build:t,past:[...e.past,e.build],future:n}:e})})),G=0,la=()=>{window.clearTimeout(G),G=0;try{localStorage.setItem(aa,JSON.stringify(ca.getState().build))}catch{}};ca.subscribe((e,t)=>{e.build!==t.build&&G===0&&(G=window.setTimeout(la,400))}),window.addEventListener(`pagehide`,()=>{G&&la()});var ua=500,da=80,eo=r()(()=>({lines:[]})),to=1,no=0,K=[],ro=()=>{no=0;let e=K;K=[],eo.setState(({lines:t})=>({lines:[...t,...e].slice(-500)}))},io=(e,t,n=null,r=null,i=[])=>{K.push({id:to++,time:n,kind:e,text:t,at:r,trace:i}),K.length>ua&&K.shift(),no===0&&(no=window.setTimeout(ro,da))},ao=()=>{K=[],eo.setState({lines:[]})},oo={BUILD:`the drone is not complete. The Workbench lists what is missing.`,POWER:`the flight controller has no power.`,SWITCH:`the arm switch was already on when the flight controller started. Switch it off first.`,BOOTING:`the flight controller is still starting.`,LINK:`there is no radio link.`,THROTTLE:`the throttle is not at zero.`,ANGLE:`the drone is tilted by more than 25°.`},so={POWER_ON:`Power on`,WATCHDOG:`Watchdog reset: the program did not finish its loop in time. Motors off.`,EXCEPTION:`Reset after an uncaught error. Motors off.`,BROWNOUT:`Brown-out reset: the supply voltage of the flight controller collapsed. Motors off.`},co=e=>e.toFixed(1),lo=e=>{switch(e.kind){case`armed`:return{kind:`system`,text:`Armed`};case`disarmed`:return{kind:`system`,text:`Disarmed`};case`halted`:return{kind:`error`,text:`The program crashed five times in a row right after starting. The flight controller has stopped trying: fix the program and flash it again.`};case`refused`:return{kind:`warn`,text:`Not armed: ${oo[e.why]}`};case`boot`:return{kind:`system`,text:e.count===1?`Boot`:`Boot number ${e.count}`};case`reset`:return{kind:e.reason===`POWER_ON`?`system`:`error`,text:so[e.reason]};case`damage`:switch(e.what){case`prop`:return{kind:`error`,text:`Propeller ${e.index+1} broke`};case`arm`:return{kind:`error`,text:`Arm ${e.index+1} broke off with its motor`};case`esc`:return{kind:`error`,text:`ESC channel ${e.index+1} burned out`};case`battery`:return{kind:`error`,text:`The battery was torn out`};case`payload`:return{kind:`error`,text:`The parcel was torn off`}}break;case`released`:return{kind:`system`,text:`Parcel released`};case`delivered`:return{kind:`system`,text:`Delivered: ${e.zone}, ${co(e.missM)} m from the middle, touched down at ${co(e.speed)} m/s`};case`missed`:return{kind:`warn`,text:`The parcel missed every delivery zone and hit the ground at ${co(e.speed)} m/s`}}},uo=(e,t)=>{switch(e.type){case`log`:case`warn`:return io(e.type,e.text,e.time),!0;case`crash`:{let{message:n,line:r,column:i,trace:a}=e.error;return io(`error`,n,e.time,r===null?null:{file:t,line:r,column:i??1},a),!0}case`event`:{let{kind:t,text:n}=lo(e.event);return io(t,n,e.time),!0}default:return!1}},es=0,q=(e=1)=>{let t=es;return es+=e,t};q(),q(),q(3),q(3),q(),q(),q(),q(),q(),q(),q(),q(),q(),q(),q(),q(3),q(3),q(),q(),q(),q(),q(),q(),q(),q(),q(),q(4),q(),q(),q(),q(),q(),q(8),q(8),q(4),q(4),q(),q(),q(),q(),q(),q(360),q(8),q(),q(),q(),q(),q(),q(3),q(3),q(3),q(16),q(24),q(),es*Float64Array.BYTES_PER_ELEMENT;var ts=1,ns=0,rs=r()(()=>({notice:null})),J=(e,t=`info`)=>{window.clearTimeout(ns),rs.setState({notice:{id:ts++,text:e,tone:t}}),ns=window.setTimeout(()=>rs.setState({notice:null}),3200+e.length*45)},is=()=>{window.clearTimeout(ns),rs.setState({notice:null})},as=`aeroforge.programs`,os=60,Y=Object.fromEntries(Object.entries(Object.assign({"../engine/firmware/templates/01_Blank_Starter.ts":`/**
 * 01 · BLANK STARTER
 *
 * The smallest useful program. It reports the hardware it finds, streams the gyro to the Blackbox and passes the
 * throttle stick straight to the motors. It does NOT stabilize anything: use it on the bench, not in the air.
 *
 * init() runs once after every boot, loop() 500 times per second (1000 on the H743).
 * Point at any name in this file to read what it means.
 */

/** Nothing balances the drone yet, so keep the motors gentle. */
const MAX_OUTPUT = 0.3;

let report: string[] = [];
let motors: readonly MotorPin[] = [];

export function init(hw: Hardware): void {
  motors = hw.motors;
  report = [
    \`\${hw.fc.model} flight controller, \${hw.fc.loopHz} loops per second\`,
    \`\${motors.length} motors, \${(hw.airframe.massKg * 1000).toFixed(0)} g, hovers at \${(hw.airframe.hoverThrottle * 100).toFixed(0)} % throttle\`,
    ...hw.buses.map((b) => \`\${b.device}: \${b.bus}, \${b.status}\`),
    ...motors.filter((m) => !m.wired).map((m) => \`Pin \${m.pin} has no ESC signal wire\`),
  ];
}

export function loop(dt: number, sensors: Sensors, rc: RcInput, state: FcState, api: FcApi): void {
  // One line per tick, so the report does not flood the console.
  const line = report.shift();
  if (line) api.log(line);

  const output = rc.armed ? rc.throttle * MAX_OUTPUT : 0;
  for (const m of motors) api.writeMotor(m.pin, output);

  api.plot('gyro roll', sensors.imu.gx);
  api.plot('gyro pitch', sensors.imu.gy);
  api.plot('gyro yaw', sensors.imu.gz);

  // Your turn. An honest first step: estimate roll and pitch from sensors.imu and write them to state.attitude.
  // The artificial horizon and the Blackbox will show them. Program 02 has a complete solution.
  void dt;
  void state;
}
`,"../engine/firmware/templates/02_Stabilized_Quad_PID.ts":`/**
 * 02 · STABILIZED QUAD, PID
 *
 * A complete flight controller, from the raw gyro to the motor pins:
 *
 *   gyro + accelerometer ─► Madgwick filter ─► attitude
 *   sticks ─► wanted attitude ─► wanted rates ─► torques ─► mixer ─► motors
 *
 * All quantities are physical: radians, newtons, newton metres. The Workbench knows the mass, the inertia and the thrust
 * of what you built, so the same gains fly a cinewhoop and a 7-inch long-range quad.
 *
 * Sticks: throttle (half = hover), roll and pitch angle, yaw rate. Without a radio link the drone levels out and sinks.
 *
 * Tuning: bench ─► Roll seesaw ─► Step response. Change P, flash, run it again and compare the curves.
 */

const DEG = Math.PI / 180;
const G = 9.80665;

// ── Settings ──────────────────────────────────────────────────────────────────────────────────

/** Attitude at full stick. */
const MAX_ANGLE = 40 * DEG;
/** Turn rate at full stick, rad/s. */
const MAX_YAW_RATE = 200 * DEG;
/** Clockwise mounting angle of the flight controller. It must match the Workbench. */
const BOARD_YAW = 0 * DEG;

/**
 * Gains of the rate loop and of the attitude loop around it. P and ANGLE are multiples of how fast the motors react:
 * a motor that needs 30 ms to spin up cannot follow harder gains, however you set them.
 */
const P = 0.85;
const I = 2.2;
const D = 0.35;
const ANGLE = 0.2;
/** Propeller drag turns the nose, and drag is weak: yaw gets softer gains and no D. */
const YAW = 0.5;

/**
 * How strongly the accelerometer corrects the gyro. A drone that speeds up feels its thrust and not gravity, so a strong
 * correction calls a long sprint "level". The gyro is good enough for a gentle one.
 */
const MADGWICK_BETA = 0.01;

/** Motors never stop in flight. */
const IDLE = 0.045;

// ── What init() learns about the drone ────────────────────────────────────────────────────────

let air: Hardware['airframe'];
let motors: readonly MotorPin[] = [];
let sumX2 = 1;
let sumY2 = 1;
let rateP = 0;
let angleP = 0;

export function init(hw: Hardware): void {
  air = hw.airframe;
  motors = hw.motors;
  sumX2 = motors.reduce((s, m) => s + m.x * m.x, 0);
  sumY2 = motors.reduce((s, m) => s + m.y * m.y, 0);
  const bandwidth = 1 / (air.motorTauS + 0.004);
  rateP = P * bandwidth;
  angleP = ANGLE * bandwidth;
}

// ── Attitude ──────────────────────────────────────────────────────────────────────────────────

/** Attitude as a quaternion: turns body axes (forward, right, down) into north, east, down. */
let q0 = 1;
let q1 = 0;
let q2 = 0;
let q3 = 0;
let roll = 0;
let pitch = 0;
let yaw = 0;
/** What the gyro reads at rest, learned while disarmed. */
const bias = [0, 0, 0];

function setAttitude(r: number, p: number, y: number): void {
  const [cr, sr, cp, sp, cy, sy] = [Math.cos(r / 2), Math.sin(r / 2), Math.cos(p / 2), Math.sin(p / 2), Math.cos(y / 2), Math.sin(y / 2)];
  q0 = cr * cp * cy + sr * sp * sy;
  q1 = sr * cp * cy - cr * sp * sy;
  q2 = cr * sp * cy + sr * cp * sy;
  q3 = cr * cp * sy - sr * sp * cy;
}

/** S. Madgwick's filter: integrate the gyro, then step down the gradient towards what the accelerometer calls down. */
function updateAttitude(dt: number, gx: number, gy: number, gz: number, ax: number, ay: number, az: number, beta: number): void {
  let d0 = 0.5 * (-q1 * gx - q2 * gy - q3 * gz);
  let d1 = 0.5 * (q0 * gx + q2 * gz - q3 * gy);
  let d2 = 0.5 * (q0 * gy - q1 * gz + q3 * gx);
  let d3 = 0.5 * (q0 * gz + q1 * gy - q2 * gx);

  // The accelerometer feels thrust, not gravity. Both agree only when the total is close to 1 g.
  const a = Math.sqrt(ax * ax + ay * ay + az * az);
  if (Math.abs(a - G) < 0.15 * G) {
    const f1 = 2 * (q1 * q3 - q0 * q2) + ax / a;
    const f2 = 2 * (q0 * q1 + q2 * q3) + ay / a;
    const f3 = 1 - 2 * (q1 * q1 + q2 * q2) + az / a;
    const s0 = -2 * q2 * f1 + 2 * q1 * f2;
    const s1 = 2 * q3 * f1 + 2 * q0 * f2 - 4 * q1 * f3;
    const s2 = -2 * q0 * f1 + 2 * q3 * f2 - 4 * q2 * f3;
    const s3 = 2 * q1 * f1 + 2 * q2 * f2;
    const s = Math.sqrt(s0 * s0 + s1 * s1 + s2 * s2 + s3 * s3);
    if (s > 1e-9) {
      // Close to the target the step shrinks, or the attitude would rattle around it.
      const k = beta * Math.min(1, s * 20) / s;
      d0 -= k * s0;
      d1 -= k * s1;
      d2 -= k * s2;
      d3 -= k * s3;
    }
  }
  q0 += d0 * dt;
  q1 += d1 * dt;
  q2 += d2 * dt;
  q3 += d3 * dt;
  const n = 1 / Math.sqrt(q0 * q0 + q1 * q1 + q2 * q2 + q3 * q3);
  q0 *= n;
  q1 *= n;
  q2 *= n;
  q3 *= n;
  roll = Math.atan2(2 * (q0 * q1 + q2 * q3), 1 - 2 * (q1 * q1 + q2 * q2));
  pitch = Math.asin(Math.max(-1, Math.min(1, 2 * (q0 * q2 - q3 * q1))));
  yaw = Math.atan2(2 * (q0 * q3 + q1 * q2), 1 - 2 * (q2 * q2 + q3 * q3));
}

// ── PID ───────────────────────────────────────────────────────────────────────────────────────

/** Rate controller of one axis. Its output is an angular acceleration, rad/s². */
class RateLoop {
  integral = 0;
  private last = 0;
  private slope = 0;
  private readonly softness: number;

  /** 1 for full gains. A softer loop also integrates more slowly, or it would swing. */
  constructor(softness = 1) {
    this.softness = softness;
  }

  run(dt: number, wanted: number, rate: number, integrate: boolean): number {
    const gain = rateP * this.softness;
    const error = wanted - rate;
    // The integral is for small errors that last: a heavy battery, a bent arm. Large ones are over soon and must not
    // wind it up, or the drone would swing back too far.
    const patience = Math.max(0, 1 - Math.abs(error) / 1.5);
    this.integral = integrate ? limit(this.integral + error * patience * gain * I * this.softness ** 2 * dt, 12 * gain) : 0;
    // The derivative is taken from the gyro, not from the error: a stick flick must not kick the motors. 60 Hz low-pass.
    this.slope += ((rate - this.last) / dt - this.slope) * Math.min(1, dt * 2 * Math.PI * 60);
    this.last = rate;
    return gain * error + this.integral - (this.softness < 1 ? 0 : D * this.slope);
  }
}

const rollLoop = new RateLoop();
const pitchLoop = new RateLoop();
const yawLoop = new RateLoop(YAW);

const limit = (v: number, max: number): number => Math.max(-max, Math.min(max, v));
const wrap = (a: number): number => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

// ── Height, only for the failsafe ─────────────────────────────────────────────────────────────

let height = 0;
let climb = 0;
let grounded = 0;

function updateClimb(dt: number, sensors: Sensors, ax: number, ay: number, az: number): void {
  const down = 2 * (q1 * q3 - q0 * q2) * ax + 2 * (q0 * q1 + q2 * q3) * ay + (1 - 2 * (q1 * q1 + q2 * q2)) * az;
  climb += (-down - G) * dt;
  height += climb * dt;
  if (sensors.baro.fresh) {
    const error = sensors.baro.altM - height;
    height += 0.08 * error;
    climb += 0.08 * error;
  }
}

/** Total lift for a gentle descent. Returns 0 once the drone has stopped sinking, because then it stands on something. */
function landingLift(dt: number, sensors: Sensors, weight: number): number {
  if (!sensors.baro.ok) return weight * 0.92;
  grounded = climb > -0.25 ? grounded + dt : 0;
  return grounded > 1.5 ? 0 : weight * (1 + limit(0.35 * (-1.2 - climb), 0.35));
}

// ── Main loop ─────────────────────────────────────────────────────────────────────────────────

let started = false;
let yawSet = 0;
let yawTorque = 0;
let volts = 0;
const thrusts = [0, 0, 0, 0, 0, 0, 0, 0];

export function loop(dt: number, sensors: Sensors, rc: RcInput, state: FcState, api: FcApi): void {
  // Sensor axes ─► drone axes, for a board that is not mounted straight ahead.
  const { imu } = sensors;
  const c = Math.cos(BOARD_YAW);
  const s = Math.sin(BOARD_YAW);
  const rawX = c * imu.gx - s * imu.gy;
  const rawY = s * imu.gx + c * imu.gy;
  const ax = c * imu.ax - s * imu.ay;
  const ay = s * imu.ax + c * imu.ay;
  const az = imu.az;

  if (!started) {
    started = true;
    volts = air.nominalV;
    height = sensors.baro.altM;
    // On the ground the accelerometer shows which way is down. After a crash in mid-air the drone falls and feels
    // nothing: then the last estimate, which survives a reset, is the better guess.
    if (Math.sqrt(ax * ax + ay * ay + az * az) > 0.7 * G) setAttitude(Math.atan2(-ay, -az), Math.atan2(ax, Math.sqrt(ay * ay + az * az)), state.attitude.yaw);
    else setAttitude(state.attitude.roll, state.attitude.pitch, state.attitude.yaw);
  }

  if (!rc.armed && Math.abs(rawX) + Math.abs(rawY) + Math.abs(imu.gz) < 0.2) {
    bias[0]! += (rawX - bias[0]!) * dt * 2;
    bias[1]! += (rawY - bias[1]!) * dt * 2;
    bias[2]! += (imu.gz - bias[2]!) * dt * 2;
  }
  const gx = rawX - bias[0]!;
  const gy = rawY - bias[1]!;
  const gz = imu.gz - bias[2]!;
  updateAttitude(dt, gx, gy, gz, ax, ay, az, state.uptimeS < 0.5 ? 1 : MADGWICK_BETA);
  updateClimb(dt, sensors, ax, ay, az);
  if (sensors.battery.volts > 5) volts += (sensors.battery.volts - volts) * Math.min(1, dt / 0.05);
  state.attitude.roll = roll;
  state.attitude.pitch = pitch;
  state.attitude.yaw = yaw;

  if (!rc.armed) {
    for (const m of motors) api.writeMotor(m.pin, 0);
    rollLoop.integral = pitchLoop.integral = yawLoop.integral = yawTorque = 0;
    yawSet = yaw;
    grounded = 0;
    state.setpoint.roll = state.setpoint.pitch = 0;
    state.setpoint.yaw = yaw;
    return;
  }

  // ── Wanted attitude and lift ──
  const weight = air.massKg * G;
  const strongest = (air.maxThrustN * motors.length) / weight;
  let rollSet = rc.roll * MAX_ANGLE;
  let pitchSet = rc.pitch * MAX_ANGLE;
  let yawRate = rc.yaw * MAX_YAW_RATE;
  let lift = 0;
  if (rc.linkOk) {
    // Half stick carries the weight. The upper half reaches for full power, gently at first.
    const up = Math.max(0, rc.throttle - 0.5) * 2;
    lift = weight * (Math.min(1, rc.throttle * 2) + (strongest - 1) * up * up);
    grounded = 0;
  } else {
    rollSet = pitchSet = yawRate = 0;
    lift = landingLift(dt, sensors, weight);
  }
  const flying = lift > 0.15 * weight;
  yawSet = flying ? wrap(yawSet + yawRate * dt) : yaw;
  // The nose may lag behind the stick, but not by more than this.
  yawSet = wrap(yaw + limit(wrap(yawSet - yaw), 30 * DEG));
  // Tilted thrust carries less: add what is missing.
  lift /= Math.max(0.6, Math.cos(roll) * Math.cos(pitch));

  // ── Attitude ─► rates ─► torques ──
  const rollRate = angleP * (rollSet - roll);
  const pitchRate = angleP * (pitchSet - pitch);
  const turnRate = yawRate + angleP * YAW * wrap(yawSet - yaw);
  const [Jx, Jy, Jz] = air.inertia;
  const rollTorque = Jx * rollLoop.run(dt, rollRate, gx, flying);
  const pitchTorque = Jy * pitchLoop.run(dt, pitchRate, gy, flying);
  // A motor that speeds up twists the frame the other way at once, long before its drag has grown. This low-pass cancels
  // the kick. Without it the yaw loop is about five times stronger than intended, and all motors rattle.
  yawTorque += (Jz * yawLoop.run(dt, turnRate, gz, flying) - yawTorque) * Math.min(1, dt / air.yawLeadS);

  // ── Mixer ──
  // Lift spreads evenly. Roll right needs more thrust on the left, pitch up more in front, yaw right more from the
  // counter-clockwise motors. In standard order, for a quad:
  //
  //      M4 CW   roll +  pitch +  yaw −     M2 CCW  roll −  pitch +  yaw +
  //      M3 CCW  roll +  pitch −  yaw +     M1 CW   roll −  pitch −  yaw −
  const n = motors.length;
  let low = Infinity;
  let high = -Infinity;
  motors.forEach((m, i) => {
    const t = (-rollTorque * m.y) / sumY2 + (pitchTorque * m.x) / sumX2 + limit((yawTorque * m.yaw) / (n * air.yawPerThrust), 0.12 * air.maxThrustN);
    thrusts[i] = t;
    low = Math.min(low, t);
    high = Math.max(high, t);
  });
  // Keep the differences between the motors, they balance the drone. The lift gives way when a motor hits its limit.
  const top = air.maxThrustN * Math.min(1.1, volts / air.nominalV);
  const shrink = Math.min(1, top / Math.max(high - low, 1e-9));
  const base = Math.max(-low * shrink, Math.min(lift / n, top - high * shrink));
  motors.forEach((m, i) => {
    api.writeMotor(m.pin, flying ? Math.max(IDLE, throttleFor(base + thrusts[i]! * shrink)) : lift > 0 ? IDLE : 0);
  });

  state.setpoint.roll = rollSet;
  state.setpoint.pitch = pitchSet;
  state.setpoint.yaw = yawSet;
  api.plot('roll rate', gx);
  api.plot('roll rate wanted', rollRate);
  api.plot('pitch rate', gy);
  api.plot('pitch rate wanted', pitchRate);
  api.plot('roll I', rollLoop.integral);
  api.plot('pitch I', pitchLoop.integral);
}

/** Throttle that makes one motor push with this force, at the present battery voltage. */
function throttleFor(newton: number): number {
  const w = Math.sqrt(Math.max(0, newton) / air.maxThrustN);
  const [c0, c1, c2, c3] = air.throttleCurve;
  return ((c0 + w * (c1 + w * (c2 + w * c3))) * air.nominalV) / Math.max(volts, 5);
}
`,"../engine/firmware/templates/03_Hexacopter_Fault_Tolerant.ts":`/**
 * 03 · HEXACOPTER, FAULT TOLERANT
 *
 * Six motors are two more than a drone needs. This program notices when one stops working and shares its load among
 * the others, in the air, within a tenth of a second:
 *
 *   sticks ─► attitude ─► wanted lift and torques ─► allocator ─► motors
 *                                                        ▲
 *   RPM telemetry ─► health check ───────────────────────┘ which motors still pull
 *
 * Try it: take off in the Flight arena, open Faults and kill any motor.
 *
 * What physics allows. The motors of a hexacopter turn CW and CCW in alternation. Without one of them the drone can still
 * hold roll, pitch and height, but its grip on yaw is almost gone: the motor opposite the dead one has to idle, and no
 * mix of the others turns the nose both ways without tipping the drone. So the allocator ranks its wishes: upright first,
 * then height, the nose last. Losing two opposite motors is survivable too.
 *
 * Sticks: throttle (half = hover), roll and pitch angle, yaw rate.
 */

const DEG = Math.PI / 180;
const G = 9.80665;

// ── Settings ──────────────────────────────────────────────────────────────────────────────────

const MAX_ANGLE = 30 * DEG;
const MAX_YAW_RATE = 120 * DEG;
/** Clockwise mounting angle of the flight controller. It must match the Workbench. */
const BOARD_YAW = 0 * DEG;

/** Loop gains as multiples of how fast the motors react, like in program 02. */
const RATE_P = 0.8;
const RATE_I = 1.8;
const RATE_D = 0.35;
const ANGLE_P = 0.2;
const YAW = 0.45;

/** A motor below this share of the speed it should have is not working. */
const DEAD_BELOW = 0.55;
/** One without a propeller races: far more speed than the throttle explains. */
const BARE_ABOVE = 1.35;
/** How long it must look broken before it counts. */
const VERDICT_S = 0.05;

/** How much a missed newton hurts: lift, roll, pitch, yaw. */
const PRIORITY = [0.2, 1, 1, 0.02] as const;
/** Slight preference for spreading the lift evenly. */
const EVEN = 0.002;
/** Motors in use never stop: least thrust as a share of the maximum. */
const IDLE = 0.004;

// ── What init() learns about the drone ────────────────────────────────────────────────────────

let air: Hardware['airframe'];
let motors: readonly MotorPin[] = [];
let arm = 0.1;
let rateP = 0;
let angleP = 0;
/** effect[i] = what one newton from motor i does: lift, roll, pitch, yaw. In newtons at the end of an arm. */
let effect: number[][] = [];

export function init(hw: Hardware): void {
  air = hw.airframe;
  motors = hw.motors;
  arm = Math.max(...motors.map((m) => Math.hypot(m.x, m.y)));
  effect = motors.map((m) => [1, -m.y / arm, m.x / arm, m.yaw]);
  const bandwidth = 1 / (air.motorTauS + 0.004);
  rateP = RATE_P * bandwidth;
  angleP = ANGLE_P * bandwidth;
}

// ── Motor health ──────────────────────────────────────────────────────────────────────────────

const alive = [true, true, true, true, true, true, true, true];
/** Speed each motor should have by now, as a share of its maximum. */
const expected = [0, 0, 0, 0, 0, 0, 0, 0];
const suspicious = [0, 0, 0, 0, 0, 0, 0, 0];
let lost = 0;

const pace = [0, 0, 0, 0, 0, 0, 0, 0];
const ranking: number[] = [];

function checkMotors(dt: number, sensors: Sensors, api: FcApi): void {
  if (!sensors.esc.ok) return;
  // RPM per expected speed is the same for all healthy motors, whatever its value. The one in the middle of the ranking
  // tells what is usual: even two motors that die at the same moment cannot shift it.
  ranking.length = 0;
  for (let i = 0; i < motors.length; i++) {
    if (!alive[i] || !motors[i]!.rpmTelemetry) continue;
    pace[i] = (sensors.esc.rpm[motors[i]!.pin - 1] ?? 0) / Math.max(expected[i]!, 0.05);
    ranking.push(pace[i]!);
  }
  if (ranking.length < 3) return;
  ranking.sort((a, b) => a - b);
  const usual = ranking[ranking.length >> 1]!;
  for (let i = 0; i < motors.length; i++) {
    if (!alive[i] || !motors[i]!.rpmTelemetry) continue;
    const own = pace[i]!;
    const odd = own < usual * DEAD_BELOW || own > usual * BARE_ABOVE;
    suspicious[i] = odd && expected[i]! > 0.12 ? suspicious[i]! + dt : 0;
    if (suspicious[i]! > VERDICT_S) {
      alive[i] = false;
      lost++;
      api.log(\`MOTOR \${motors[i]!.pin} LOST: \${own < usual ? 'it stopped turning' : 'it spins without a propeller'}. \${motors.length - lost} motors left, land soon.\`);
    }
  }
}

// ── Allocator ─────────────────────────────────────────────────────────────────────────────────

/** Thrust of every motor in newtons. Kept between ticks: the next answer is close to the last one. */
const thrust = [0, 0, 0, 0, 0, 0, 0, 0];
const missing = [0, 0, 0, 0];

/**
 * Finds the thrusts that come closest to the wanted lift and torques. A motor can only push, never harder than its
 * maximum, and a dead one not at all. The method is plain: visit one motor after the other, give each the thrust that
 * helps most with what is still missing, and go round again. PRIORITY settles conflicts.
 */
function allocate(lift: number, roll: number, pitch: number, yaw: number, top: number): void {
  const n = motors.length;
  const share = lift / Math.max(1, n - lost);
  missing[0] = lift;
  missing[1] = roll;
  missing[2] = pitch;
  missing[3] = yaw;
  for (let i = 0; i < n; i++) {
    if (!alive[i]) thrust[i] = 0;
    for (let k = 0; k < 4; k++) missing[k]! -= effect[i]![k]! * thrust[i]!;
  }
  for (let round = 0; round < 12; round++) {
    for (let i = 0; i < n; i++) {
      if (!alive[i]) continue;
      const e = effect[i]!;
      let gain = EVEN * (share - thrust[i]!);
      let cost = EVEN;
      for (let k = 0; k < 4; k++) {
        gain += PRIORITY[k]! * e[k]! * missing[k]!;
        cost += PRIORITY[k]! * e[k]! * e[k]!;
      }
      const next = Math.max(IDLE * top, Math.min(top, thrust[i]! + gain / cost));
      for (let k = 0; k < 4; k++) missing[k]! -= e[k]! * (next - thrust[i]!);
      thrust[i] = next;
    }
  }
}

// ── Attitude ──────────────────────────────────────────────────────────────────────────────────

/** Which way is down, in the drone's own axes (forward, right, down). Level: 0, 0, 1. */
let dx = 0;
let dy = 0;
let dz = 1;
let yaw = 0;
const bias = [0, 0, 0];

function updateAttitude(dt: number, gx: number, gy: number, gz: number, ax: number, ay: number, az: number, trust: number): void {
  // The world stands still, so in the drone's axes "down" turns against the gyro.
  const x = dx + (dy * gz - dz * gy) * dt;
  const y = dy + (dz * gx - dx * gz) * dt;
  const z = dz + (dx * gy - dy * gx) * dt;
  const a = Math.sqrt(ax * ax + ay * ay + az * az);
  // At rest the accelerometer points up. In a manoeuvre it does not, and the total differs from 1 g.
  const k = Math.abs(a - G) < 0.12 * G ? trust * dt : 0;
  dx = x + k * (-ax / Math.max(a, 1) - x);
  dy = y + k * (-ay / Math.max(a, 1) - y);
  dz = z + k * (-az / Math.max(a, 1) - z);
  const n = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
  dx *= n;
  dy *= n;
  dz *= n;
  yaw = wrap(yaw + ((gy * dy + gz * dz) / Math.max(0.1, dy * dy + dz * dz)) * dt);
}

const limit = (v: number, max: number): number => Math.max(-max, Math.min(max, v));
const wrap = (a: number): number => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

// ── Rate control ──────────────────────────────────────────────────────────────────────────────

const integral = [0, 0, 0];
const lastRate = [0, 0, 0];
const slope = [0, 0, 0];

/** Torque in N·m that brings one axis to the wanted rate. A softer loop also integrates more slowly, or it would swing. */
function rateLoop(axis: 0 | 1 | 2, dt: number, wanted: number, rate: number, softness: number, integrate: boolean): number {
  const gain = rateP * softness;
  const error = wanted - rate;
  const patience = Math.max(0, 1 - Math.abs(error) / 1.5);
  integral[axis] = integrate ? limit(integral[axis]! + error * patience * gain * RATE_I * softness ** 2 * dt, 10 * gain) : 0;
  slope[axis]! += ((rate - lastRate[axis]!) / dt - slope[axis]!) * Math.min(1, dt * 2 * Math.PI * 50);
  lastRate[axis] = rate;
  return air.inertia[axis] * (gain * error + integral[axis]! - (axis === 2 ? 0 : RATE_D * slope[axis]!));
}

// ── Failsafe descent ──────────────────────────────────────────────────────────────────────────

let height = 0;
let climb = 0;
let resting = 0;

function updateClimb(dt: number, sensors: Sensors, ax: number, ay: number, az: number): void {
  climb += (-(ax * dx + ay * dy + az * dz) - G) * dt;
  height += climb * dt;
  if (sensors.baro.fresh) {
    const error = sensors.baro.altM - height;
    height += 0.08 * error;
    climb += 0.08 * error;
  }
}

/** Lift for a gentle descent. 0 once the drone has stopped sinking, because then it stands on something. */
function landingLift(dt: number, sensors: Sensors, weight: number): number {
  if (!sensors.baro.ok) return weight * 0.92;
  resting = climb > -0.25 ? resting + dt : 0;
  return resting > 1.5 ? 0 : weight * (1 + limit(0.35 * (-1.2 - climb), 0.35));
}

// ── Main loop ─────────────────────────────────────────────────────────────────────────────────

let started = false;
let yawSet = 0;
let yawTorque = 0;
let volts = 0;
let clock = 0;

export function loop(dt: number, sensors: Sensors, rc: RcInput, state: FcState, api: FcApi): void {
  const { imu } = sensors;
  const c = Math.cos(BOARD_YAW);
  const s = Math.sin(BOARD_YAW);
  const rawX = c * imu.gx - s * imu.gy;
  const rawY = s * imu.gx + c * imu.gy;
  const ax = c * imu.ax - s * imu.ay;
  const ay = s * imu.ax + c * imu.ay;
  const { az } = imu;
  clock += dt;

  if (!started) {
    started = true;
    volts = air.nominalV;
    height = sensors.baro.altM;
    // After a reset in mid-air the last estimate is the best guess: a falling drone cannot feel which way is down.
    const a = state.attitude;
    dx = -Math.sin(a.pitch);
    dy = Math.sin(a.roll) * Math.cos(a.pitch);
    dz = Math.cos(a.roll) * Math.cos(a.pitch);
    yaw = a.yaw;
    if (motors.some((m) => !m.rpmTelemetry)) api.log('Some ESCs report no RPM: a failure of their motors cannot be detected.');
  }
  if (!rc.armed && Math.abs(rawX) + Math.abs(rawY) + Math.abs(imu.gz) < 0.2) {
    bias[0]! += (rawX - bias[0]!) * dt * 2;
    bias[1]! += (rawY - bias[1]!) * dt * 2;
    bias[2]! += (imu.gz - bias[2]!) * dt * 2;
  }
  const gx = rawX - bias[0]!;
  const gy = rawY - bias[1]!;
  const gz = imu.gz - bias[2]!;
  updateAttitude(dt, gx, gy, gz, ax, ay, az, state.uptimeS < 0.5 ? 10 : 0.15);
  updateClimb(dt, sensors, ax, ay, az);
  if (sensors.battery.volts > 5) volts += (sensors.battery.volts - volts) * Math.min(1, dt / 0.05);
  state.attitude.roll = Math.atan2(dy, dz);
  state.attitude.pitch = Math.asin(limit(-dx, 1));
  state.attitude.yaw = yaw;

  if (!rc.armed) {
    for (let i = 0; i < motors.length; i++) {
      api.writeMotor(motors[i]!.pin, 0);
      expected[i] = thrust[i] = 0;
    }
    integral.fill(0);
    yawTorque = 0;
    yawSet = yaw;
    resting = 0;
    state.setpoint.roll = state.setpoint.pitch = 0;
    state.setpoint.yaw = yaw;
    return;
  }

  // ── Wishes ──
  const weight = air.massKg * G;
  const strongest = (air.maxThrustN * motors.length) / weight;
  let rollSet = rc.roll * MAX_ANGLE;
  let pitchSet = rc.pitch * MAX_ANGLE;
  let yawRate = rc.yaw * MAX_YAW_RATE;
  let lift = 0;
  if (rc.linkOk) {
    const up = Math.max(0, rc.throttle - 0.5) * 2;
    lift = weight * (Math.min(1, rc.throttle * 2) + (strongest - 1) * up * up);
    resting = 0;
  } else {
    rollSet = pitchSet = yawRate = 0;
    lift = landingLift(dt, sensors, weight);
  }
  const flying = lift > 0.15 * weight;
  // With a motor missing the nose goes where it wants: only slow it down.
  yawSet = flying && lost === 0 ? wrap(yaw + limit(wrap(yawSet + yawRate * dt - yaw), 25 * DEG)) : yaw;
  lift /= Math.max(0.6, dz);

  // ── Attitude ─► rates ─► torques ──
  // The turn that carries the present "down" to the wanted one. Works at any attitude, also upside down.
  const wx = -Math.sin(pitchSet);
  const wy = Math.sin(rollSet) * Math.cos(pitchSet);
  const wz = Math.cos(rollSet) * Math.cos(pitchSet);
  const tx = wy * dz - wz * dy;
  const ty = wz * dx - wx * dz;
  const tz = wx * dy - wy * dx;
  const sin = Math.sqrt(tx * tx + ty * ty + tz * tz);
  const angle = Math.atan2(sin, wx * dx + wy * dy + wz * dz);
  const k = sin > 1e-6 ? (limit(angleP * angle, 6) / sin) : 0;
  const turn = yawRate + angleP * YAW * wrap(yawSet - yaw);
  const rollTorque = rateLoop(0, dt, k * tx, gx, 1, flying);
  const pitchTorque = rateLoop(1, dt, k * ty, gy, 1, flying);
  // Speeding a motor up twists the frame at once, its drag follows later: smooth the order, see program 02.
  yawTorque += (rateLoop(2, dt, k * tz + turn, gz, YAW, flying && lost === 0) - yawTorque) * Math.min(1, dt / air.yawLeadS);

  // ── Motors ──
  if (flying) checkMotors(dt, sensors, api);
  const top = air.maxThrustN * Math.min(1.1, volts / air.nominalV);
  if (flying) allocate(lift, rollTorque / arm, pitchTorque / arm, limit(yawTorque / air.yawPerThrust, top), top);
  for (let i = 0; i < motors.length; i++) {
    const w = !alive[i] || lift <= 0 ? 0 : flying ? Math.sqrt(thrust[i]! / air.maxThrustN) : 0.1;
    api.writeMotor(motors[i]!.pin, w > 0 ? throttleFor(w) : 0);
    expected[i]! += (w - expected[i]!) * Math.min(1, dt / air.motorTauS);
  }

  state.setpoint.roll = rollSet;
  state.setpoint.pitch = pitchSet;
  state.setpoint.yaw = yawSet;
  // Green: all well. Flashing red: land.
  api.setLed(lost === 0 ? 0x18ff70 : clock % 0.4 < 0.2 ? 0xff2010 : 0x200000);
  api.setBuzzer(lost > 0 && clock % 1 < 0.12);
  api.plot('motors alive', motors.length - lost);
  api.plot('missing roll N', missing[1]!);
  api.plot('missing yaw N', missing[3]!);
}

/** Throttle for a speed given as a share of the maximum, at the present battery voltage. */
function throttleFor(w: number): number {
  const [c0, c1, c2, c3] = air.throttleCurve;
  return ((c0 + w * (c1 + w * (c2 + w * c3))) * air.nominalV) / Math.max(volts, 5);
}
`,"../engine/firmware/templates/04_Altitude_GPS_Hold.ts":`/**
 * 04 · ALTITUDE AND GPS HOLD, RETURN TO HOME
 *
 * Autonomy mode: the built-in stabilizer flies the drone, this program only tells it where to go, 50 times per second.
 *
 *   sticks moved       fly that way; the stick sets a speed, not an angle
 *   sticks centred     stop, then hold position and height, whatever the wind does
 *   link lost,
 *   battery low, or
 *   AUX1 switched on   return to home and land
 *
 * A straight line home may lead through a skyscraper. The way out was free, so the way home is the same way back: the
 * program drops a crumb every few metres and follows the trail in reverse. A reset in mid-air wipes the trail. Then the
 * drone climbs above the roofs first and comes home from there.
 *
 * Take-off: arm, then push the throttle above the middle. Landing: hold the throttle at the bottom.
 */

const DEG = Math.PI / 180;

// ── Settings ──────────────────────────────────────────────────────────────────────────────────

/** Speeds at full stick. */
const MAX_SPEED = 10;
const MAX_CLIMB = 3;
const MAX_SINK = 2;
const MAX_TURN = 100 * DEG;
/** Sticks this close to the middle count as centred. */
const DEADBAND = 0.07;

/** Seconds without a radio link before the drone turns back. */
const LINK_PATIENCE = 0.6;
/** Cell voltage under load that means "go home now", as a distance below nominal. */
const RESERVE_V = 0.35;

const CRUMB_SPACING = 7;
/** Last part of the way home: wait here above the pad until everything is calm. */
const FINAL_HEIGHT = 6;
/** Height for the way home when there is no trail to follow. Above every roof. */
const RETURN_HEIGHT = 150;
/** Within this distance of the pad there is nothing in the way. */
const HOME_RADIUS = 12;

// ── Memory ────────────────────────────────────────────────────────────────────────────────────

type Phase = 'ground' | 'flying' | 'returning' | 'landing' | 'landed';

interface Crumb {
  north: number;
  east: number;
  altM: number;
}

let phase: Phase = 'ground';
let trail: Crumb[] = [];
let overRoofs = false;
let holding = false;
let climbing = false;
let heading = 0;
let silence = 0;
let lowVolts = 0;
let stickDown = 0;
let clock = 0;
let nominalV = 0;
let warned = false;

export function init(hw: Hardware): void {
  nominalV = hw.airframe.nominalV;
  hw.config.maxSpeed = MAX_SPEED;
  hw.config.maxClimb = MAX_CLIMB;
}

// ── The trail ─────────────────────────────────────────────────────────────────────────────────

const distance = (a: Crumb, b: Crumb): number => Math.hypot(a.north - b.north, a.east - b.east, a.altM - b.altM);

function dropCrumb(here: Crumb): void {
  const last = trail[trail.length - 1];
  if (last && distance(last, here) < CRUMB_SPACING) return;
  // Back at a place we have been to: forget the loop in between.
  const seen = trail.findIndex((c) => distance(c, here) < CRUMB_SPACING);
  if (seen >= 0) trail.length = seen + 1;
  else trail.push({ ...here });
}

// ── Main loop ─────────────────────────────────────────────────────────────────────────────────

/** Stick with a dead middle. Beyond it the response starts gently. */
function stick(v: number): number {
  const x = Math.max(0, Math.abs(v) - DEADBAND) / (1 - DEADBAND);
  return Math.sign(v) * x * (0.4 + 0.6 * x);
}

function enter(next: Phase, why: string, api: FcApi): void {
  phase = next;
  api.log(why);
}

export function missionLoop(dt: number, sensors: Sensors, rc: RcInput, nav: Autopilot, api: FcApi): void {
  clock += dt;
  silence = rc.linkOk ? 0 : silence + dt;
  const { battery } = sensors;
  const limitV = battery.cells > 0 ? nominalV / battery.cells - RESERVE_V : 0;
  lowVolts = battery.volts > 5 && battery.cellVolts < limitV ? lowVolts + dt : 0;

  if (!nav.armed) {
    phase = 'ground';
    trail = [];
    heading = nav.yaw;
    api.setLed(nav.positionOk ? 0x2060ff : 0xff8000);
    api.setBuzzer(false);
    return;
  }
  const here: Crumb = { north: nav.north, east: nav.east, altM: nav.altM };

  if (phase === 'ground') {
    // In the air right after a reset: carry on.
    if (nav.airborne) {
      heading = nav.yaw;
      enter('flying', 'Awake in mid-air: holding position.', api);
    } else if (rc.linkOk && rc.throttle > 0.5 + DEADBAND) {
      holding = climbing = warned = false;
      enter('flying', nav.positionOk ? 'Take-off. Position lock is active.' : 'Take-off WITHOUT position lock: the wind will carry the drone away.', api);
    }
  }

  if (phase === 'flying') {
    dropCrumb(here);
    const why = silence > LINK_PATIENCE ? 'Radio link lost' : lowVolts > 2 ? \`Battery low (\${battery.cellVolts.toFixed(2)} V per cell)\` : rc.aux1 > 0.5 ? 'Return switch' : '';
    if (why) {
      const start = trail[0];
      overRoofs = !start || Math.hypot(start.north, start.east) > HOME_RADIUS;
      if (nav.positionOk) {
        nav.goTo(here.north, here.east);
        enter('returning', overRoofs ? \`\${why}: returning to home above the roofs.\` : \`\${why}: returning to home along \${trail.length} waypoints.\`, api);
      } else enter('landing', \`\${why}, and no position: landing right here.\`, api);
    } else fly(dt, rc, nav, api);
  }

  if (phase === 'returning') {
    // The pilot is back and wants the drone: hand it over.
    const moved = Math.abs(rc.roll) + Math.abs(rc.pitch) > 0.3;
    if (rc.linkOk && moved && rc.aux1 < 0.5 && lowVolts === 0) {
      holding = climbing = false;
      heading = nav.yaw;
      enter('flying', 'The pilot has the sticks again.', api);
    } else goHome(here, nav, api);
  }

  if (phase === 'landing') {
    nav.land();
    if (!nav.airborne) enter('landed', 'Landed. Disarm to stop the motors.', api);
  }
  // On the ground again and the stick is up: another flight.
  if (phase === 'landed' && rc.linkOk && rc.aux1 < 0.5 && rc.throttle > 0.5 + DEADBAND) phase = 'ground';

  const blink = clock % 0.5 < 0.25;
  api.setLed(phase === 'returning' || phase === 'landing' ? (blink ? 0xff3000 : 0) : nav.positionOk ? 0x18ff70 : 0xff8000);
  api.setBuzzer((phase === 'returning' || phase === 'landing') && clock % 1.5 < 0.1);
  api.plot('altitude', nav.altM);
  api.plot('ground speed', Math.hypot(nav.velN, nav.velE));
  api.plot('distance to home', Math.hypot(nav.north, nav.east));
}

/** The pilot flies. Whatever they let go of is held. */
function fly(dt: number, rc: RcInput, nav: Autopilot, api: FcApi): void {
  // Nose down means forward.
  const forward = -stick(rc.pitch) * MAX_SPEED;
  const right = stick(rc.roll) * MAX_SPEED;
  if (forward !== 0 || right !== 0) {
    nav.setBodyVelocity(forward, right);
    holding = false;
  } else if (!holding && nav.positionOk) {
    // Aim for the point where the drone comes to rest, not for where the stick was released.
    nav.goTo(nav.north + nav.velN * 0.8, nav.east + nav.velE * 0.8);
    holding = true;
  }

  const up = stick(rc.throttle * 2 - 1);
  if (up !== 0) {
    // Without a rangefinder nobody knows how near the ground is: go easy below the height of a house.
    const slow = nav.aglM === Infinity && nav.altM < 4 ? 0.35 : 1;
    nav.setClimbRate(up > 0 ? up * MAX_CLIMB : up * MAX_SINK * slow);
    climbing = true;
  } else if (climbing) {
    nav.setAltitude(nav.altM + nav.velU * 0.4);
    climbing = false;
  }

  heading += stick(rc.yaw) * MAX_TURN * dt;
  nav.setYaw(heading);

  if (!nav.positionOk && nav.airborne && !warned) {
    warned = true;
    api.log('Position lost: only height and attitude are held.');
  } else if (nav.positionOk) warned = false;

  // Stick at the bottom and nothing moves any more: we are standing on something.
  stickDown = rc.throttle < 0.05 && nav.airborne && nav.velU > -0.3 ? stickDown + dt : 0;
  if (stickDown > 0.4 || (rc.throttle < 0.05 && nav.aglM < 1)) enter('landing', 'Landing.', api);
}

/** One step along the trail towards the pad. */
function goHome(here: Crumb, nav: Autopilot, api: FcApi): void {
  const off = Math.hypot(here.north, here.east);
  if (overRoofs) {
    nav.setAltitude(RETURN_HEIGHT);
    nav.faceTo(0, 0);
    if (here.altM > RETURN_HEIGHT - 4 || off < HOME_RADIUS) nav.goTo(0, 0);
    if (off < 2) {
      overRoofs = false;
      trail = [];
    }
    return;
  }
  // Skip the crumbs we have reached. Of the rest, the last one is next.
  while (trail.length > 1 && Math.hypot(trail[trail.length - 1]!.north - here.north, trail[trail.length - 1]!.east - here.east) < 4) {
    const crumb = trail[trail.length - 1]!;
    if (Math.abs(crumb.altM - here.altM) > 3) break;
    trail.pop();
  }
  if (trail.length > 1) {
    const next = trail[trail.length - 1]!;
    nav.goTo(next.north, next.east);
    nav.setAltitude(Math.max(next.altM, 3));
    nav.faceTo(next.north, next.east);
    return;
  }
  nav.goTo(0, 0);
  nav.setAltitude(FINAL_HEIGHT);
  if (off < 1.2 && Math.hypot(nav.velN, nav.velE) < 0.5 && Math.abs(here.altM - FINAL_HEIGHT) < 1.5) enter('landing', 'Above the pad: landing.', api);
}
`,"../engine/firmware/templates/05_City_Autonomous_LiDAR_Delivery.ts":`/**
 * 05 · CITY DELIVERY WITH LIDAR
 *
 * Arm it and watch: the drone takes off, flies to a rooftop, finds its own way around every tower that is taller than its
 * route, lowers the parcel onto the pad, lets go and comes home.
 *
 *   LiDAR ─► clearance in every direction ─► best heading ─► velocity ─► built-in stabilizer
 *
 * How it steers: the scan becomes a ring of 72 directions with the free distance in each. Of the free ones it takes the
 * one closest to the target, with a preference for the way it is already going, so it does not dither in front of a wall.
 * A second rule keeps it honest: never move towards anything faster than the drone can brake, whatever the plan says.
 *
 * AUX1 aborts: straight back home with the parcel.
 */

const DEG = Math.PI / 180;

// ── Settings ──────────────────────────────────────────────────────────────────────────────────

/** Zone to deliver to: 0 to 4, or 'nearest'. */
const TARGET: number | 'nearest' = 'nearest';

const CRUISE_SPEED = 11;
/** Fly this far above the roof we are going to. */
const ROOF_MARGIN = 14;
/** Never closer to anything than this. */
const KEEP_AWAY = 4.5;
/** Things further below than this are roofs to fly over, not obstacles. */
const FLOOR = -5;
/** Braking the drone counts on, m/s². Far less than it can do. */
const BRAKING = 2.2;
/** Height above the roof at which the parcel is dropped. */
const DROP_HEIGHT = 0.9;

// ── Memory ────────────────────────────────────────────────────────────────────────────────────

type Phase = 'ready' | 'climb' | 'cruise' | 'lower' | 'drop' | 'leave' | 'home' | 'land' | 'done';

const RING = 72;
/** Free distance in 72 directions, clockwise from north, metres. */
const clearance = new Float64Array(RING);
/** How long ago each direction was last seen blocked. Remembers a wall between two scans. */
const seen = new Float64Array(RING);

let phase: Phase = 'ready';
let zone: Place = { name: 'home', north: 0, east: 0, altM: 0, radiusM: 3 };
let zones: readonly Place[] = [];
let elevations: readonly number[] = [];
let cruiseAlt = 20;
/** Direction of flight chosen last, radians clockwise from north. */
let course = 0;
let timer = 0;
let clock = 0;
let best = Infinity;
let stuck = 0;

export function init(hw: Hardware): void {
  zones = hw.mission.zones;
  elevations = hw.lidar?.elevationsDeg ?? [];
  hw.config.maxSpeed = CRUISE_SPEED;
  hw.config.maxClimb = 4;
  hw.config.maxTiltDeg = 30;
}

const wrap = (a: number): number => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

function enter(next: Phase, message: string, api: FcApi): void {
  phase = next;
  timer = 0;
  best = Infinity;
  stuck = 0;
  api.log(message);
}

// ── Seeing ────────────────────────────────────────────────────────────────────────────────────

/** Turns one scan into free distances around the drone, level with the horizon however the drone leans. */
function look(sensors: Sensors, nav: Autopilot, dt: number): void {
  for (let i = 0; i < RING; i++) {
    seen[i]! += dt;
    if (seen[i]! > 0.6) clearance[i] = Infinity;
  }
  const { lidar } = sensors;
  if (!lidar.ok || !lidar.fresh) return;
  const cr = Math.cos(nav.roll);
  const sr = Math.sin(nav.roll);
  const cp = Math.cos(nav.pitch);
  const sp = Math.sin(nav.pitch);
  for (let a = 0; a < lidar.azimuths; a++) {
    const bearing = (a / lidar.azimuths) * 2 * Math.PI;
    for (let e = 0; e < lidar.elevations; e++) {
      const range = lidar.at(a, e);
      if (range === Infinity) continue;
      // The ray in the drone's axes: forward, right, down.
      const flat = Math.cos(elevations[e]! * DEG) * range;
      const x = Math.cos(bearing) * flat;
      const y = Math.sin(bearing) * flat;
      const z = -Math.sin(elevations[e]! * DEG) * range;
      // Undo roll, then pitch.
      const y1 = y * cr - z * sr;
      const z1 = y * sr + z * cr;
      const ahead = x * cp + z1 * sp;
      const down = -x * sp + z1 * cp;
      if (-down < FLOOR) continue;
      const far = Math.hypot(ahead, y1);
      const i = Math.floor((wrap(nav.yaw + Math.atan2(y1, ahead)) / (2 * Math.PI) + 1) * RING) % RING;
      if (seen[i]! > 0.03 || far < clearance[i]!) clearance[i] = far;
      seen[i] = 0;
    }
  }
}

/** How far the drone can fly along \`direction\` before anything comes closer than KEEP_AWAY to its side. */
function freePath(direction: number): number {
  let free = 60;
  for (let i = 0; i < RING; i++) {
    const far = clearance[i]!;
    if (far === Infinity) continue;
    const off = wrap(((i + 0.5) / RING) * 2 * Math.PI - direction);
    if (Math.abs(off) > Math.PI / 2 - 0.01) continue;
    if (far * Math.sin(Math.abs(off)) < KEEP_AWAY) free = Math.min(free, far * Math.cos(off));
  }
  return free;
}

// ── Steering ──────────────────────────────────────────────────────────────────────────────────

let wantN = 0;
let wantE = 0;

/**
 * Takes away every part of the wanted velocity that would run into something. The drone is heavy and drifts on for
 * seconds after a turn, so what it really does counts as well: too fast towards a wall means steering away from it.
 */
function keepOff(nav: Autopilot): void {
  for (let i = 0; i < RING; i++) {
    const far = clearance[i]!;
    if (far > 45) continue;
    const bearing = ((i + 0.5) / RING) * 2 * Math.PI;
    const n = Math.cos(bearing);
    const e = Math.sin(bearing);
    const spare = far - KEEP_AWAY;
    const limit = spare > 0 ? Math.sqrt(2 * BRAKING * spare) : spare;
    const excess = Math.max(wantN * n + wantE * e - limit, nav.velN * n + nav.velE * e - limit);
    if (excess <= 0) continue;
    wantN -= excess * n;
    wantE -= excess * e;
  }
}

/** Flies towards a place at the cruise height, around whatever stands in the way. Returns the distance that is left. */
function cruiseTo(place: Place, nav: Autopilot, api: FcApi, dt: number): number {
  const north = place.north - nav.north;
  const east = place.east - nav.east;
  const left = Math.hypot(north, east);
  const straight = Math.atan2(east, north);
  const speed = Math.hypot(nav.velN, nav.velE);
  // Look as far ahead as it takes to stop, and some more. Not beyond the target.
  const needed = Math.min(left, KEEP_AWAY + 8 + (speed * speed) / (2 * BRAKING));

  let choice = straight;
  let free = freePath(straight);
  if (free < needed) {
    let lowest = Infinity;
    for (let i = 0; i < RING; i++) {
      const direction = (i / RING) * 2 * Math.PI;
      const path = freePath(direction);
      // A blocked direction is not forbidden, only expensive: in a dead end the longest way out wins.
      const blocked = Math.max(0, 1 - path / needed) * 6;
      const cost = Math.abs(wrap(direction - straight)) + 0.7 * Math.abs(wrap(direction - course)) + blocked;
      if (cost < lowest) {
        lowest = cost;
        choice = direction;
        free = path;
      }
    }
  }
  course = choice;
  const safe = Math.sqrt(2 * BRAKING * Math.max(0, free - KEEP_AWAY));
  const v = Math.min(CRUISE_SPEED, safe, Math.sqrt(2 * 1.6 * left) + 0.3);
  wantN = v * Math.cos(course);
  wantE = v * Math.sin(course);
  keepOff(nav);
  nav.setVelocity(wantN, wantE);
  nav.setYaw(course);
  nav.setAltitude(cruiseAlt);

  // No progress for a while: this route is walled off at this height. Go higher.
  if (left < best - 1) {
    best = left;
    stuck = 0;
  } else stuck += dt;
  if (stuck > 14) {
    cruiseAlt += 12;
    stuck = 0;
    best = left;
    api.log(\`No way through at this height: climbing to \${cruiseAlt.toFixed(0)} m.\`);
  }
  api.plot('clearance ahead', free);
  api.plot('distance left', left);
  return left;
}

// ── Mission ───────────────────────────────────────────────────────────────────────────────────

const HOME: Place = { name: 'home', north: 0, east: 0, altM: 0, radiusM: 2 };

export function missionLoop(dt: number, sensors: Sensors, rc: RcInput, nav: Autopilot, api: FcApi): void {
  clock += dt;
  timer += dt;
  look(sensors, nav, dt);

  if (!nav.armed) {
    phase = 'ready';
    timer = 0;
    api.setLed(0x2060ff);
    api.setGimbal(0, 0);
    return;
  }
  if (rc.aux1 > 0.5 && (phase === 'climb' || phase === 'cruise' || phase === 'lower')) enter('leave', 'Aborted: coming home with the parcel.', api);

  const off = Math.hypot(zone.north - nav.north, zone.east - nav.east);
  const speed = Math.hypot(nav.velN, nav.velE);
  const above = nav.aglM < Infinity ? nav.aglM : nav.altM - zone.altM;

  switch (phase) {
    case 'ready': {
      if (timer < 1) break;
      if (!nav.positionOk || zones.length === 0) {
        if (timer < 1 + dt) api.log(zones.length === 0 ? 'No delivery zone in this world. Staying on the ground.' : 'Waiting for a position.');
        break;
      }
      const far = (z: Place): number => Math.hypot(z.north - nav.north, z.east - nav.east);
      zone = TARGET === 'nearest' ? zones.reduce((a, b) => (far(b) < far(a) ? b : a)) : zones[Math.min(TARGET, zones.length - 1)]!;
      cruiseAlt = Math.max(nav.altM + 12, zone.altM + ROOF_MARGIN);
      if (!sensors.lidar.ok) api.log('WARNING: no LiDAR. The drone is blind and will fly into towers.');
      enter('climb', \`Parcel for \${zone.name}: \${far(zone).toFixed(0)} m away, roof at \${zone.altM.toFixed(0)} m. Cruising at \${cruiseAlt.toFixed(0)} m.\`, api);
      nav.takeoff(cruiseAlt);
      break;
    }
    case 'climb':
      nav.setAltitude(cruiseAlt);
      if (nav.altM > cruiseAlt - 2) enter('cruise', 'At cruise height. On my way.', api);
      break;
    case 'cruise':
      if (cruiseTo(zone, nav, api, dt) < 4) enter('lower', \`Above \${zone.name}. Lowering the parcel.\`, api);
      break;
    case 'lower': {
      nav.goTo(zone.north, zone.east);
      api.setGimbal(-90 * DEG, 0);
      // The better the drone sits above the middle, the faster it sinks. Gusts push it about, so waiting for perfect
      // calm would mean waiting for ever. Outside the pad it stays at its height.
      const calm = Math.max(0, 1 - off / 2.5) * Math.max(0, 1 - speed / 3);
      nav.setClimbRate(-calm * Math.min(2, Math.max(0.5, (above - DROP_HEIGHT) * 0.6)));
      if (above < DROP_HEIGHT + 0.15 && off < 1.5) {
        api.releasePayload();
        enter('drop', \`Parcel released \${off.toFixed(1)} m from the middle.\`, api);
      }
      break;
    }
    case 'drop':
      nav.setClimbRate(0);
      if (timer > 1) enter('leave', 'Coming home.', api);
      break;
    case 'leave':
      api.setGimbal(0, 0);
      nav.setVelocity(0, 0);
      nav.setAltitude(cruiseAlt);
      if (nav.altM > cruiseAlt - 2) enter('home', 'At cruise height again.', api);
      break;
    case 'home':
      if (cruiseTo(HOME, nav, api, dt) < 3) {
        nav.goTo(0, 0);
        enter('land', 'Above the helipad. Landing.', api);
      }
      break;
    case 'land':
      nav.goTo(0, 0);
      if (timer > 2 && Math.hypot(nav.north, nav.east) < 1.5) nav.land();
      if (timer > 3 && !nav.airborne) enter('done', 'Mission complete. Disarm to stop the motors.', api);
      break;
    case 'done':
      break;
  }
  api.setLed(phase === 'drop' ? 0xffffff : phase === 'lower' ? 0xffb000 : phase === 'done' ? 0x18ff70 : clock % 1 < 0.15 ? 0xff2020 : 0x00a0ff);
  api.plot('altitude', nav.altM);
  api.plot('height above roof', Math.min(above, 60));
}
`})).map(([e,t])=>[e.slice(e.lastIndexOf(`/`)+1),t.replaceAll(`\r
`,`
`)])),ss=`01_Blank_Starter.ts`,cs=`/**
 * The built-in stabilizer flies, this program decides where to. missionLoop() runs 50 times per second.
 * Every command to \`nav\` stays active until another one replaces it.
 */

let step = 0;

export function init(hw: Hardware): void {
  hw.config.maxSpeed = 6;
  step = 0;
}

export function missionLoop(dt: number, sensors: Sensors, rc: RcInput, nav: Autopilot, api: FcApi): void {
  if (!rc.armed) {
    step = 0;
    return;
  }
  if (step === 0) {
    nav.takeoff(10);
    api.log('Climbing to 10 m');
    step = 1;
  } else if (step === 1 && nav.altM > 9.5) {
    nav.goTo(30, 0);
    api.log('Flying 30 m north');
    step = 2;
  } else if (step === 2 && nav.north > 29) {
    nav.land();
    api.log('Landing');
    step = 3;
  }

  api.plot('height', nav.altM);
  void dt;
  void sensors;
}
`,ls=e=>typeof e==`string`,X=r()(()=>{let e={edits:{},open:Object.keys(Y).find(e=>e.startsWith(`02`))??`01_Blank_Starter.ts`};try{let t=JSON.parse(localStorage.getItem(as)??`null`);if(typeof t?.edits!=`object`||t.edits===null)return e;let n=Object.fromEntries(Object.entries(t.edits).filter(e=>e[0].endsWith(`.ts`)&&ls(e[1])));return{edits:n,open:ls(t.open)&&(t.open in Y||t.open in n)?t.open:e.open}}catch{return e}}),us=e=>e in Y,ds=e=>X.getState().edits[e]??Y[e]??``,ec=(e,t)=>{let n=e.slice(0,-3),r=e;for(let e=2;r in t||r in Y;e++)r=`${n}_${e}.ts`;return r},tc={open(e){let{edits:t}=X.getState();(e in Y||e in t)&&X.setState({open:e})},edit(e,t){X.setState(({edits:n})=>{if(n[e]===t)return{edits:n};if(Y[e]!==t)return{edits:{...n,[e]:t}};let{[e]:r,...i}=n;return{edits:i}})},create(e,t){let{edits:n}=X.getState(),r=ec((e=>`${e.normalize(`NFC`).replace(/\.ts$/i,``).replace(/[\\/:*?"<>|\p{Cc}]/gu,` `).trim().replace(/\s+/g,`_`).slice(0,os)||`Program`}.ts`)(e),n);return X.setState({edits:{...n,[r]:t.replaceAll(`\r
`,`
`)},open:r}),r},discard(e){X.setState(({edits:t,open:n})=>{let{[e]:r,...i}=t;return{edits:i,open:n===e&&!us(e)?ss:n}})}},Z=0,nc=!1,rc=()=>{window.clearTimeout(Z),Z=0;try{localStorage.setItem(as,JSON.stringify(X.getState())),nc=!1}catch{nc||J(`This browser does not store the programs. Save them as files before you close the page.`,`warn`),nc=!0}};X.subscribe(()=>{Z===0&&(Z=window.setTimeout(rc,400))}),window.addEventListener(`pagehide`,()=>{Z&&rc()});var ic=`/aeroforge-3d/assets/esbuild-BaXVPFT2.wasm`,ac=`The program needs a function loop(dt, sensors, rc, state, api) or missionLoop(dt, sensors, rc, nav, api).`,oc={loader:`ts`,format:`cjs`,target:`es2022`,supported:{"dynamic-import":!1},sourcemap:`external`,sourcesContent:!1,charset:`utf8`,logLevel:`silent`,logLimit:50,tsconfigRaw:{compilerOptions:{target:`es2022`,useDefineForClassFields:!0,verbatimModuleSyntax:!1}}},sc=4e5,cc=(e,t)=>new TextDecoder().decode(new TextEncoder().encode(e).subarray(0,t)).length,lc=e=>e.split(/\r\n|[\n\r\u2028\u2029]/).length,uc=e=>{let t=e.location;if(!t)return{message:e.text,line:1,column:1,length:1};let n=cc(t.lineText,t.column);return{message:e.text,line:t.line,column:n+1,length:Math.max(1,cc(t.lineText,t.column+t.length)-n)}},dc=e=>{let t=typeof e==`object`&&e&&`errors`in e?e.errors:null;return Array.isArray(t)?t:[]},el=async(e,t,n)=>{if(n.length>sc)return{ok:!1,errors:[{message:`The program is too large for the flight controller (limit ${sc/1e3} kB).`,line:1,column:1,length:1}]};let r={...oc,sourcefile:t};try{let i=await e(`${n}
export {};`,r);return/\b(loop|missionLoop)\b/.test(i.code)?{ok:!0,image:{name:t,code:i.code,map:i.map},warnings:i.warnings.map(uc)}:{ok:!1,errors:[{message:ac,line:1,column:1,length:1}]}}catch(t){let i=dc(t);if(i.length===0)throw t;let a=lc(n);if(i.some(e=>(e.location?.line??0)>a)){let t=await e(n,r).then(()=>[],dc);t.length>0&&(i=t)}return{ok:!1,errors:i.map(uc).map(e=>e.line>a?{...e,line:a,column:1}:e)}}},tl=null,nl=async(e,t)=>el(((tl??=(async()=>{let e=await i(()=>import(`./browser-C8tGvZci.js`),[]);return await e.initialize({wasmURL:ic}),e.transform})()).catch(()=>tl=null),await tl),e,t),rl=`aeroforge.firmware`,il={image:null,source:``,factory:!0,busy:!1},Q=r()(()=>{try{let e=JSON.parse(localStorage.getItem(rl)??`null`),t=e?.image;return typeof t?.name!=`string`||typeof t.code!=`string`||typeof t.map!=`string`||typeof e?.source!=`string`?il:{image:{name:t.name,code:t.code,map:t.map},source:e.source,factory:e.factory===!0,busy:!1}}catch{return il}}),al=e=>Object.keys(Y).find(t=>t.startsWith(e))??``,ol=e=>{let t=new Set(e.parts.map(e=>R(e.componentId).kind));return z(e.frameId).arms.length===6?al(`03`):t.has(`lidar`)&&t.has(`cargo`)&&t.has(`gps`)?al(`05`):t.has(`gps`)||t.has(`flow`)?al(`04`):al(`02`)},sl=async(e,t,n)=>{Q.setState({busy:!0});try{let r=await nl(e,t);if(r.ok){Q.setState({image:r.image,source:t,factory:n});try{let{image:e}=r;localStorage.setItem(rl,JSON.stringify({image:e,source:t,factory:n}))}catch{}}return r}finally{Q.setState({busy:!1})}},cl=(e,t)=>{let n=ds(e);return sl(e,n,e===ol(t)&&n===Y[e])},ll=async e=>{let{image:t,source:n,factory:r}=Q.getState(),i=ol(e);if(t&&(!r||t.name===i&&n===Y[i]))return t;let a=await sl(i,Y[i]??``,!0);if(!a.ok)throw Error(`${i}: ${a.errors[0]?.message??`does not compile`}`);return a.image},ul=`aeroforge.ide`,dl={codeWidth:.56,drawerHeight:.28,viewHeight:.46},eu=()=>{try{let e=JSON.parse(localStorage.getItem(ul)??`null`),t=(e,t)=>typeof e==`number`&&e>.05&&e<.95?e:t;return{codeWidth:t(e?.codeWidth,dl.codeWidth),drawerHeight:t(e?.drawerHeight,dl.drawerHeight),viewHeight:t(e?.viewHeight,dl.viewHeight)}}catch{return dl}},$=r()(()=>({...eu(),drawer:`console`,tab:`motors`,side:`code`,rejected:null,crash:null,problems:[],target:null}));$.subscribe((e,t)=>{if(e.codeWidth!==t.codeWidth||e.drawerHeight!==t.drawerHeight||e.viewHeight!==t.viewHeight)try{localStorage.setItem(ul,JSON.stringify({codeWidth:e.codeWidth,drawerHeight:e.drawerHeight,viewHeight:e.viewHeight}))}catch{}});var tu={reveal(e,t,n){X.setState({open:e}),$.setState({side:`code`,target:{file:e,line:t,column:n}})},async flash(){let e=X.getState().open;try{let t=await cl(e,ca.getState().build);if(t.ok){$.setState({rejected:null,crash:null,drawer:`console`}),J(`${e} is on the flight controller.`,`ok`);return}$.setState({rejected:{file:e,errors:t.errors},drawer:`problems`});let n=t.errors.length;J(`Not flashed: ${n===1?`one syntax error`:`${n} syntax errors`} in ${e}.${Q.getState().image?` The flight controller keeps its old program.`:``}`,`bad`)}catch(e){io(`error`,`The compiler could not be started: ${e instanceof Error?e.message:String(e)}`),J(`The compiler could not be started. The console has the details.`,`bad`)}}};export{v as $,B as A,tr as B,ta as C,ni as D,oi as E,li as F,rn as G,R as H,ti as I,E as J,nn as K,ai as L,H as M,ii as N,lr as O,ci as P,ee as Q,or as R,ra as S,si as T,z as U,rr as V,ir as W,C as X,ie as Y,y as Z,ao as _,Q as a,te as at,eo as b,Y as c,r as ct,ds as d,b as et,X as f,oo as g,rs as h,ol as i,S as it,ea as j,ur as k,us as l,n as lt,J as m,$ as n,x as nt,ss as o,ne as ot,is as p,T as q,ll as r,re as rt,cs as s,g as st,tu as t,_ as tt,tc as u,lo as v,ar as w,ca as x,uo as y,er as z};