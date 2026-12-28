const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/typescript-SM_WukCJ.js","assets/editor.api-BWLZcain.js","assets/rolldown-runtime-BLXQ4ufn.js","assets/editor-h5yhy8_2.css"])))=>i.map(i=>d[i]);
import{a as e,d as t,f,n,t as m,u}from"./ideStore-CsXEEL3d.js";import{c,l,n as p,o,r,s,u as a}from"./editor.api-BWLZcain.js";import{d,i,n as h,r as g,t as _}from"./register-bojV-Kkf.js";import{t as v}from"./preload-helper-DnBDXGB9.js";var y=`__monacoFindWidgetTabIndexPatchApplied`,b=`__monacoFindWidgetOriginalTabIndex`;function x(e,t){let f=e?._domNode;if(!f)return;let n=f.querySelectorAll(`input, textarea, [tabindex], [role="button"], [role="checkbox"]`);for(let e of n)if(e instanceof HTMLElement){if(t){if(!(b in e.dataset))continue;let t=e.dataset[b];t===``?e.removeAttribute(`tabindex`):e.tabIndex=Number(t),delete e.dataset[b]}else b in e.dataset||(e.dataset[b]=e.getAttribute(`tabindex`)??``),e.tabIndex=-1}}if(!d[y]){let e=d.prototype._reveal,t=d.prototype._hide;d.prototype._reveal=function(...t){e.apply(this,t),x(this,!0)},d.prototype._hide=function(...e){t.apply(this,e),x(this,!1)},d[y]=!0}var S={},C={},w=class e{static getOrCreate(t){return C[t]||(C[t]=new e(t)),C[t]}constructor(e){this._languageId=e,this._loadingTriggered=!1,this._lazyLoadPromise=new Promise((e,t)=>{this._lazyLoadPromiseResolve=e,this._lazyLoadPromiseReject=t})}load(){return this._loadingTriggered||(this._loadingTriggered=!0,S[this._languageId].loader().then(e=>this._lazyLoadPromiseResolve(e),e=>this._lazyLoadPromiseReject(e))),this._lazyLoadPromise}};(function(e){let t=e.id;S[t]=e,a.register(e);let f=w.getOrCreate(t);a.registerTokensProviderFactory(t,{create:async()=>(await f.load()).language}),a.onLanguageEncountered(t,async()=>{let e=await f.load();a.setLanguageConfiguration(t,e.conf)})})({id:`typescript`,extensions:[`.ts`,`.tsx`,`.cts`,`.mts`],aliases:[`TypeScript`,`ts`,`typescript`],mimetypes:[`text/typescript`],loader:()=>v(()=>import(`./typescript-SM_WukCJ.js`),__vite__mapDeps([0,1,2,3]))}),globalThis.MonacoEnvironment={getWorker:(e,t)=>t===`typescript`?new Worker(new URL(`/aeroforge-3d/assets/types.worker-uJLgAfOT.js`,``+import.meta.url),{type:`module`,name:`aeroforge-types`}):new Worker(new URL(`/aeroforge-3d/assets/editor.worker-B9sGX5TC.js`,``+import.meta.url),{type:`module`,name:`aeroforge-editor`})},i.setCompilerOptions({target:g.ESNext,lib:[`es2022`],module:_.ESNext,moduleResolution:h.NodeJs,moduleDetection:3,types:[],strict:!0,noUncheckedIndexedAccess:!0,noImplicitReturns:!0,noFallthroughCasesInSwitch:!0,allowNonTsExtensions:!0,noEmit:!0}),i.setDiagnosticsOptions({onlyVisible:!0}),i.setExtraLibs([{content:`/**
 * AEROFORGE firmware SDK. These types are global: no imports are needed or possible.
 * Axes are FRD (x forward, y right, z down), angles are radians, roll right / pitch up / yaw clockwise are positive.
 */

interface MotorPin {
  /** Number to pass to \`api.writeMotor\`. */
  readonly pin: number;
  /** An ESC signal pad is soldered to this pin. */
  readonly wired: boolean;
  /** \`sensors.esc.rpm[pin - 1]\` is live. */
  readonly rpmTelemetry: boolean;
  /** Where the motor with this number sits in the standard order, metres forward and right of the frame centre. */
  readonly x: number;
  readonly y: number;
  readonly spin: 'CW' | 'CCW';
  /** +1 when more thrust here turns the nose clockwise (a CCW motor), −1 otherwise. */
  readonly yaw: 1 | -1;
}

interface Place {
  readonly name: string;
  /** Metres from the home pad. */
  readonly north: number;
  readonly east: number;
  /** Height of the surface above the home pad, metres. */
  readonly altM: number;
  readonly radiusM: number;
}

/** Settings of the built-in stabilizer. Change them in \`init()\`; they only matter in autonomy mode. */
interface StabilizerConfig {
  /** Mounting angle of the flight controller, clockwise from above. */
  boardYawDeg: number;
  maxTiltDeg: number;
  /** Horizontal and vertical speed limits, m/s. */
  maxSpeed: number;
  maxClimb: number;
  /** Set to true when every motor turns opposite to the standard order. */
  propsOut: boolean;
}

interface Hardware {
  readonly fc: {
    readonly model: 'F405' | 'F722' | 'H743';
    readonly loopHz: number;
    readonly motorPins: number;
    readonly uarts: number;
    readonly watchdogMs: number;
    readonly osd: boolean;
  };
  /** One entry per motor position of the frame. */
  readonly motors: readonly MotorPin[];
  readonly sensors: {
    readonly baro: boolean;
    readonly gps: boolean;
    readonly compass: boolean;
    readonly flow: boolean;
    readonly lidar: boolean;
    readonly sonar: boolean;
    readonly voltage: boolean;
    readonly current: boolean;
  };
  readonly buses: readonly { readonly device: string; readonly bus: string; readonly status: string }[];
  /** Figures the Workbench computed from the parts you installed. */
  readonly airframe: {
    readonly massKg: number;
    /** Moments of inertia about the roll, pitch and yaw axes, kg·m². */
    readonly inertia: readonly [roll: number, pitch: number, yaw: number];
    /** Static thrust of one motor at full throttle and \`nominalV\`, newtons. */
    readonly maxThrustN: number;
    /** Yaw torque per newton of thrust, metres. */
    readonly yawPerThrust: number;
    /**
     * A motor that speeds up twists the frame at once, long before its propeller drag has grown. This is how many seconds
     * that kick is ahead. Smooth the yaw torque with this time constant, or the yaw loop is several times too strong.
     */
    readonly yawLeadS: number;
    readonly hoverThrottle: number;
    readonly motorTauS: number;
    readonly nominalV: number;
    /** throttle = c0 + c1·w + c2·w² + c3·w³ with w = sqrt(thrust / maxThrustN). */
    readonly throttleCurve: readonly [number, number, number, number];
  };
  readonly lidar: { readonly azimuths: number; readonly elevationsDeg: readonly number[]; readonly maxRangeM: number } | null;
  readonly mission: { readonly home: Place; readonly zones: readonly Place[] };
  readonly config: StabilizerConfig;
}

interface Sensors {
  /** Seconds since power-on of the simulation. */
  readonly timeS: number;
  /** In the flight controller's own axes: a rotated board gives rotated readings. */
  readonly imu: {
    readonly gx: number; readonly gy: number; readonly gz: number;
    readonly ax: number; readonly ay: number; readonly az: number;
    readonly tempC: number;
  };
  /** \`altM\` is relative to the home pad. \`fresh\` is true on the tick a new sample arrived. */
  readonly baro: { readonly ok: boolean; readonly fresh: boolean; readonly altM: number; readonly pressurePa: number; readonly tempC: number };
  /** 10 Hz and about 120 ms old. */
  readonly gps: {
    readonly ok: boolean; readonly fresh: boolean; readonly fix: boolean; readonly sats: number; readonly hdop: number;
    readonly north: number; readonly east: number; readonly altM: number;
    readonly velN: number; readonly velE: number; readonly velU: number;
  };
  /** Clockwise from north. Bends when large currents flow close to the mast. */
  readonly compass: { readonly ok: boolean; readonly headingRad: number };
  /** Ground speed along the drone's forward and right axes, m/s, and height above the surface. */
  readonly flow: {
    readonly ok: boolean; readonly vx: number; readonly vy: number;
    /** 0 to 1. Below about 0.3 the speeds are noise. */
    readonly quality: number;
    readonly rangeM: number; readonly rangeOk: boolean;
  };
  readonly lidar: {
    readonly ok: boolean;
    readonly fresh: boolean;
    readonly azimuths: number;
    readonly elevations: number;
    readonly maxRangeM: number;
    /** ranges[elevation * azimuths + azimuth]. Azimuth 0 is straight ahead, growing clockwise. No return: Infinity. */
    readonly ranges: ArrayLike<number>;
    at(azimuth: number, elevation: number): number;
    /** Shortest range between two bearings (degrees, clockwise from the nose) over the three middle rings. */
    sector(fromDeg: number, toDeg: number): number;
  };
  /** Metres; Infinity beyond 4.5 m. */
  readonly sonar: { readonly ok: boolean; readonly front: number; readonly right: number; readonly back: number; readonly left: number };
  readonly battery: { readonly volts: number; readonly cellVolts: number; readonly amps: number; readonly mahUsed: number; readonly cells: number };
  /** Index = pin − 1. DShot ESCs only. */
  readonly esc: { readonly ok: boolean; readonly rpm: ArrayLike<number>; readonly tempC: ArrayLike<number> };
}

interface RcInput {
  /** 0 to 1. */
  readonly throttle: number;
  /** −1 to 1: right, nose up and clockwise are positive. */
  readonly roll: number;
  readonly pitch: number;
  readonly yaw: number;
  readonly aux1: number;
  readonly aux2: number;
  readonly aux3: number;
  readonly aux4: number;
  readonly armed: boolean;
  /** False after the link has been silent for 250 ms. The sticks then hold their last values. */
  readonly linkOk: boolean;
  readonly rssi: number;
}

interface FcState {
  /** Write your attitude estimate here. The OSD horizon and the Blackbox read it. Survives a reset. */
  readonly attitude: { roll: number; pitch: number; yaw: number };
  /** Write the attitude you are trying to reach. */
  readonly setpoint: { roll: number; pitch: number; yaw: number };
  /** Write the position you believe in (metres north, east, up of home), or leave it alone. */
  readonly position: { north: number; east: number; altM: number };
  /** 24 numbers of backup RAM. Unlike your variables they survive a watchdog reset; all zero after power-on. */
  readonly backup: Float64Array;
  /** 1 after power-on, higher after every reset. */
  readonly bootCount: number;
  readonly resetReason: 'POWER_ON' | 'WATCHDOG' | 'EXCEPTION' | 'BROWNOUT';
  /** Seconds since the last boot. */
  readonly uptimeS: number;
}

interface FcApi {
  /** Drives an FC motor PIN (1-based), 0 to 1. The wiring decides which motor turns. */
  writeMotor(pin: number, value01: number): void;
  /** Gimbal angles, radians. Positive pitch looks up. */
  setGimbal(pitch: number, roll: number): void;
  /** Opens the cargo pod. */
  releasePayload(): void;
  /** 0xRRGGBB */
  setLed(hex: number): void;
  setBuzzer(on: boolean): void;
  /** Streams a named channel to the Blackbox. Up to 16 different names. */
  plot(name: string, value: number): void;
  /** Serial console, at most 40 lines per second. */
  log(...message: unknown[]): void;
}

/** High-level commands to the built-in stabilizer. Each command stays active until you replace it. */
interface Autopilot {
  readonly north: number;
  readonly east: number;
  /** Metres above the home pad. */
  readonly altM: number;
  /** Height above whatever is below, or Infinity when nothing measures it. */
  readonly aglM: number;
  readonly velN: number;
  readonly velE: number;
  readonly velU: number;
  readonly roll: number;
  readonly pitch: number;
  readonly yaw: number;
  readonly armed: boolean;
  readonly airborne: boolean;
  /** False while neither GPS nor optical flow can hold a position. */
  readonly positionOk: boolean;
  setVelocity(north: number, east: number): void;
  /** Along the drone's current heading. */
  setBodyVelocity(forward: number, right: number): void;
  goTo(north: number, east: number): void;
  setAltitude(altM: number): void;
  setClimbRate(up: number): void;
  setYaw(rad: number): void;
  faceTo(north: number, east: number): void;
  hold(): void;
  takeoff(altM: number): void;
  land(): void;
}
`,filePath:`file:///sdk.d.ts`}]),c.defineTheme(`aeroforge`,{base:`vs-dark`,inherit:!0,rules:[{token:``,foreground:`d3dadd`},{token:`comment`,foreground:`8e9ba2`},{token:`keyword`,foreground:`8fc1e3`},{token:`string`,foreground:`e0bd84`},{token:`regexp`,foreground:`e0bd84`},{token:`number`,foreground:`d6f04a`},{token:`type.identifier`,foreground:`9ad9c4`},{token:`delimiter`,foreground:`b4bfc4`}],colors:{"editor.background":`#14181a`,"editor.foreground":`#d3dadd`,"editorLineNumber.foreground":`#6d7b82`,"editorLineNumber.activeForeground":`#eaeeef`,"editor.lineHighlightBackground":`#1a1f22`,"editor.lineHighlightBorder":`#00000000`,"editor.selectionBackground":`#4a5a2a`,"editor.inactiveSelectionBackground":`#343f22`,"editor.wordHighlightBackground":`#2f373b`,"editor.wordHighlightStrongBackground":`#3a454a`,"editor.findMatchBackground":`#7a5a16`,"editor.findMatchHighlightBackground":`#4d3c18`,"editorCursor.foreground":`#d6f04a`,"editorIndentGuide.background1":`#262d31`,"editorIndentGuide.activeBackground1":`#455056`,"editorBracketMatch.background":`#2f373b`,"editorBracketMatch.border":`#6d7b82`,"editorError.foreground":`#ff6a5e`,"editorWarning.foreground":`#f5a524`,"editorInfo.foreground":`#8fc1e3`,"editorWidget.background":`#1a1f22`,"editorWidget.border":`#455056`,"editorHoverWidget.background":`#1a1f22`,"editorHoverWidget.border":`#455056`,"editorSuggestWidget.background":`#1a1f22`,"editorSuggestWidget.border":`#455056`,"editorSuggestWidget.selectedBackground":`#2f373b`,"editorSuggestWidget.highlightForeground":`#d6f04a`,"editorOverviewRuler.border":`#00000000`,"scrollbar.shadow":`#00000000`,"scrollbarSlider.background":`#6d7b8255`,"scrollbarSlider.hoverBackground":`#6d7b82aa`,"scrollbarSlider.activeBackground":`#8e9ba2cc`,"list.hoverBackground":`#22282b`,"list.focusBackground":`#2f373b`,"input.background":`#0e1112`,"input.border":`#455056`,"inputOption.activeBackground":`#455056`,focusBorder:`#d6f04a`}});var T=`aeroforge`,E=`/programs/`,D=e=>s.from({scheme:`file`,path:E+e}),O=new Map,k=e=>{let f=D(e),n=t(e),m=c.getModel(f);return m?(m.getValue(c.EndOfLinePreference.LF)!==n&&m.pushEditOperations(null,[{range:m.getFullModelRange(),text:n}],()=>null),m):c.createModel(n,`typescript`,f)},{MarkerSeverity:A}=l,j=class{editor;marks;off=[];name=``;constructor(e){this.editor=c.create(e,{model:null,theme:`aeroforge`,ariaLabel:`Program. Ctrl+M switches whether the Tab key leaves the editor.`,automaticLayout:!0,fontFamily:`'JetBrains Mono', ui-monospace, 'Cascadia Mono', monospace`,fontSize:13,lineHeight:20,fontLigatures:!1,tabSize:2,minimap:{enabled:!1},scrollBeyondLastLine:!1,stickyScroll:{enabled:!1},bracketPairColorization:{enabled:!1},fixedOverflowWidgets:!0,padding:{top:10,bottom:10},renderLineHighlight:`line`,lineNumbersMinChars:4,overviewRulerBorder:!1,unicodeHighlight:{ambiguousCharacters:!1}}),this.marks=this.editor.createDecorationsCollection(),this.editor.addCommand(r.CtrlCmd|p.KeyS,()=>void m.flash()),this.editor.addCommand(r.CtrlCmd|p.Enter,()=>void m.flash());let l=this.editor.onDidChangeModelContent(e=>{let t=this.editor.getModel();t&&!e.isFlush&&(u.edit(this.name,t.getValue(c.EndOfLinePreference.LF)),n.getState().rejected?.file===this.name&&n.setState({rejected:null}))}),o=c.onDidChangeMarkers(e=>{let t=this.editor.getModel()?.uri.toString();e.some(e=>e.toString()===t)&&this.publish()});this.off.push(()=>l.dispose(),()=>o.dispose(),f.subscribe((e,f)=>{e.open===this.name?e.edits!==f.edits&&t(this.name)!==this.text()&&k(this.name):this.show(e.open);for(let n of Object.keys(f.edits))t(n)===``&&!(n in e.edits)&&this.forget(n)}),n.subscribe((e,t)=>{(e.rejected!==t.rejected||e.crash!==t.crash)&&this.mark(),e.target&&e.target!==t.target&&this.go(e.target)})),this.show(f.getState().open);let{target:s}=n.getState();s&&this.go(s)}text(){return this.editor.getModel()?.getValue(c.EndOfLinePreference.LF)??``}keepView(){let e=this.name&&this.editor.saveViewState();e&&O.set(this.name,e)}show(e){this.keepView(),this.name=e,this.editor.setModel(k(e));let t=O.get(e);t&&this.editor.restoreViewState(t),this.mark(),this.publish()}forget(e){O.delete(e),c.getModel(D(e))?.dispose()}go(e){e.file===this.name&&(this.editor.setPosition({lineNumber:e.line,column:e.column}),this.editor.revealLineInCenter(e.line),this.editor.focus())}mark(){let t=this.editor.getModel();if(!t)return;let{rejected:f,crash:m}=n.getState(),u=f?.file===this.name?f.errors:[];c.setModelMarkers(t,T,u.map(e=>({severity:A.Error,message:e.message,source:`compiler`,startLineNumber:e.line,startColumn:e.column,endLineNumber:e.line,endColumn:e.column+e.length})));let l=m?.file===this.name&&e.getState().source===this.text();this.marks.set(l&&m.line<=t.getLineCount()?[{range:new o(m.line,1,m.line,t.getLineMaxColumn(m.line)),options:{isWholeLine:!0,className:`crash-line`,linesDecorationsClassName:`crash-edge`,after:{content:`   ${m.message.slice(0,160)}`,inlineClassName:`crash-note`,cursorStops:c.InjectedTextCursorStops.None},overviewRuler:{color:`#ff6a5e`,position:c.OverviewRulerLane.Full},stickiness:c.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges}}]:[])}publish(){let e=this.editor.getModel();if(!e)return;let t=c.getModelMarkers({resource:e.uri}),f=new Set(t.filter(e=>e.owner!==T&&e.severity===A.Error).map(e=>e.startLineNumber)),m=t.filter(e=>e.severity>=A.Warning).filter(e=>e.owner!==T||!f.has(e.startLineNumber)).map(e=>({severity:e.severity===A.Error?`error`:`warning`,message:e.message.replace(/ Do you need to (change your target library|install type definitions)\?[^]*$/,` A program on the flight controller has the SDK and plain JavaScript, nothing else.`),line:e.startLineNumber,column:e.startColumn,source:e.owner===T?`compiler`:`types`})).sort((e,t)=>e.line-t.line||e.column-t.column);n.setState({problems:m})}dispose(){this.keepView();for(let e of this.off.splice(0))e();this.marks.clear(),this.editor.dispose()}};export{j as CodeEditor};