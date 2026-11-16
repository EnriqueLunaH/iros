var Ze=()=>{};var tt=function(t){let e=[],n=0;for(let s=0;s<t.length;s++){let i=t.charCodeAt(s);i<128?e[n++]=i:i<2048?(e[n++]=i>>6|192,e[n++]=i&63|128):(i&64512)===55296&&s+1<t.length&&(t.charCodeAt(s+1)&64512)===56320?(i=65536+((i&1023)<<10)+(t.charCodeAt(++s)&1023),e[n++]=i>>18|240,e[n++]=i>>12&63|128,e[n++]=i>>6&63|128,e[n++]=i&63|128):(e[n++]=i>>12|224,e[n++]=i>>6&63|128,e[n++]=i&63|128)}return e},rn=function(t){let e=[],n=0,s=0;for(;n<t.length;){let i=t[n++];if(i<128)e[s++]=String.fromCharCode(i);else if(i>191&&i<224){let o=t[n++];e[s++]=String.fromCharCode((i&31)<<6|o&63)}else if(i>239&&i<365){let o=t[n++],r=t[n++],a=t[n++],c=((i&7)<<18|(o&63)<<12|(r&63)<<6|a&63)-65536;e[s++]=String.fromCharCode(55296+(c>>10)),e[s++]=String.fromCharCode(56320+(c&1023))}else{let o=t[n++],r=t[n++];e[s++]=String.fromCharCode((i&15)<<12|(o&63)<<6|r&63)}}return e.join("")},K={byteToCharMap_:null,charToByteMap_:null,byteToCharMapWebSafe_:null,charToByteMapWebSafe_:null,ENCODED_VALS_BASE:"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789",get ENCODED_VALS(){return this.ENCODED_VALS_BASE+"+/="},get ENCODED_VALS_WEBSAFE(){return this.ENCODED_VALS_BASE+"-_."},HAS_NATIVE_SUPPORT:typeof atob=="function",encodeByteArray(t,e){if(!Array.isArray(t))throw Error("encodeByteArray takes an array as a parameter");this.init_();let n=e?this.byteToCharMapWebSafe_:this.byteToCharMap_,s=[];for(let i=0;i<t.length;i+=3){let o=t[i],r=i+1<t.length,a=r?t[i+1]:0,c=i+2<t.length,d=c?t[i+2]:0,_=o>>2,g=(o&3)<<4|a>>4,W=(a&15)<<2|d>>6,z=d&63;c||(z=64,r||(W=64)),s.push(n[_],n[g],n[W],n[z])}return s.join("")},encodeString(t,e){return this.HAS_NATIVE_SUPPORT&&!e?btoa(t):this.encodeByteArray(tt(t),e)},decodeString(t,e){return this.HAS_NATIVE_SUPPORT&&!e?atob(t):rn(this.decodeStringToByteArray(t,e))},decodeStringToByteArray(t,e){this.init_();let n=e?this.charToByteMapWebSafe_:this.charToByteMap_,s=[];for(let i=0;i<t.length;){let o=n[t.charAt(i++)],a=i<t.length?n[t.charAt(i)]:0;++i;let d=i<t.length?n[t.charAt(i)]:64;++i;let g=i<t.length?n[t.charAt(i)]:64;if(++i,o==null||a==null||d==null||g==null)throw new fe;let W=o<<2|a>>4;if(s.push(W),d!==64){let z=a<<4&240|d>>2;if(s.push(z),g!==64){let on=d<<6&192|g;s.push(on)}}}return s},init_(){if(!this.byteToCharMap_){this.byteToCharMap_={},this.charToByteMap_={},this.byteToCharMapWebSafe_={},this.charToByteMapWebSafe_={};for(let t=0;t<this.ENCODED_VALS.length;t++)this.byteToCharMap_[t]=this.ENCODED_VALS.charAt(t),this.charToByteMap_[this.byteToCharMap_[t]]=t,this.byteToCharMapWebSafe_[t]=this.ENCODED_VALS_WEBSAFE.charAt(t),this.charToByteMapWebSafe_[this.byteToCharMapWebSafe_[t]]=t,t>=this.ENCODED_VALS_BASE.length&&(this.charToByteMap_[this.ENCODED_VALS_WEBSAFE.charAt(t)]=t,this.charToByteMapWebSafe_[this.ENCODED_VALS.charAt(t)]=t)}}},fe=class extends Error{constructor(){super(...arguments),this.name="DecodeBase64StringError"}},an=function(t){let e=tt(t);return K.encodeByteArray(e,!0)},he=function(t){return an(t).replace(/\./g,"")},nt=function(t){try{return K.decodeString(t,!0)}catch(e){console.error("base64Decode failed: ",e)}return null};function q(t){return st(void 0,t)}function st(t,e){if(!(e instanceof Object))return e;switch(e.constructor){case Date:let n=e;return new Date(n.getTime());case Object:t===void 0&&(t={});break;case Array:t=[];break;default:return e}for(let n in e)!e.hasOwnProperty(n)||!cn(n)||(t[n]=st(t[n],e[n]));return t}function cn(t){return t!=="__proto__"}function F(){if(typeof self<"u")return self;if(typeof window<"u")return window;if(typeof global<"u")return global;throw new Error("Unable to locate global object.")}var ln=()=>F().__FIREBASE_DEFAULTS__,un=()=>{if(typeof process>"u"||typeof process.env>"u")return;let t=process.env.__FIREBASE_DEFAULTS__;if(t)return JSON.parse(t)},dn=()=>{if(typeof document>"u")return;let t;try{t=document.cookie.match(/__FIREBASE_DEFAULTS__=([^;]+)/)}catch{return}let e=t&&nt(t[1]);return e&&JSON.parse(e)},fn=()=>{try{return Ze()||ln()||un()||dn()}catch(t){console.info(`Unable to get __FIREBASE_DEFAULTS__ due to: ${t}`);return}};var pe=()=>fn()?.config;var w=class{constructor(){this.reject=()=>{},this.resolve=()=>{},this.promise=new Promise((e,n)=>{this.resolve=e,this.reject=n})}wrapCallback(e){return(n,s)=>{n?this.reject(n):this.resolve(s),typeof e=="function"&&(this.promise.catch(()=>{}),e.length===1?e(n):e(n,s))}}};function B(){try{return typeof indexedDB=="object"}catch{return!1}}function it(){return new Promise((t,e)=>{try{let n=!0,s="validate-browser-context-for-indexeddb-analytics-module",i=self.indexedDB.open(s);i.onsuccess=()=>{i.result.close(),n||self.indexedDB.deleteDatabase(s),t(!0)},i.onupgradeneeded=()=>{n=!1},i.onerror=()=>{e(i.error?.message||"")}}catch(n){e(n)}})}var hn="FirebaseError",S=class t extends Error{constructor(e,n,s){super(n),this.code=e,this.customData=s,this.name=hn,Object.setPrototypeOf(this,t.prototype),Error.captureStackTrace&&Error.captureStackTrace(this,k.prototype.create)}},k=class{constructor(e,n,s){this.service=e,this.serviceName=n,this.errors=s}create(e,...n){let s=n[0]||{},i=`${this.service}/${e}`,o=this.errors[e],r=o?pn(o,s):"Error",a=`${this.serviceName}: ${r} (${i}).`;return new S(i,a,s)}};function pn(t,e){try{let n=0,s="";for(;n<t.length;){let i=t.indexOf("{$",n);if(i===-1){s+=t.substring(n);break}let o=t.indexOf("}",i+2);if(o===-1){s+=t.substring(n);break}let r=t.substring(i+2,o),a=e[r];s+=t.substring(n,i)+(a!=null?String(a):`<${r}?>`),n=o+1}return s}catch{return t}}function Y(t,e){if(t===e)return!0;let n=Object.keys(t),s=Object.keys(e);for(let i of n){if(!s.includes(i))return!1;let o=t[i],r=e[i];if(et(o)&&et(r)){if(!Y(o,r))return!1}else if(o!==r)return!1}for(let i of s)if(!n.includes(i))return!1;return!0}function et(t){return t!==null&&typeof t=="object"}var mn=1e3,gn=2,En=14400*1e3,bn=.5;function ot(t,e=mn,n=gn){let s=e*Math.pow(n,t),i=Math.round(bn*s*(Math.random()-.5)*2);return Math.min(En,s+i)}function J(t){return t&&t._delegate?t._delegate:t}var y=class{constructor(e,n,s){this.name=e,this.instanceFactory=n,this.type=s,this.multipleInstances=!1,this.serviceProps={},this.instantiationMode="LAZY",this.onInstanceCreated=null}setInstantiationMode(e){return this.instantiationMode=e,this}setMultipleInstances(e){return this.multipleInstances=e,this}setServiceProps(e){return this.serviceProps=e,this}setInstanceCreatedCallback(e){return this.onInstanceCreated=e,this}};var N="[DEFAULT]";var me=class{constructor(e,n){this.name=e,this.container=n,this.component=null,this.instances=new Map,this.instancesDeferred=new Map,this.instancesOptions=new Map,this.onInitCallbacks=new Map}get(e){let n=this.normalizeInstanceIdentifier(e);if(!this.instancesDeferred.has(n)){let s=new w;if(this.instancesDeferred.set(n,s),this.isInitialized(n)||this.shouldAutoInitialize())try{let i=this.getOrInitializeService({instanceIdentifier:n});i&&s.resolve(i)}catch{}}return this.instancesDeferred.get(n).promise}getImmediate(e){let n=this.normalizeInstanceIdentifier(e?.identifier),s=e?.optional??!1;if(this.isInitialized(n)||this.shouldAutoInitialize())try{return this.getOrInitializeService({instanceIdentifier:n})}catch(i){if(s)return null;throw i}else{if(s)return null;throw Error(`Service ${this.name} is not available`)}}getComponent(){return this.component}setComponent(e){if(e.name!==this.name)throw Error(`Mismatching Component ${e.name} for Provider ${this.name}.`);if(this.component)throw Error(`Component for ${this.name} has already been provided`);if(this.component=e,!!this.shouldAutoInitialize()){if(yn(e))try{this.getOrInitializeService({instanceIdentifier:N})}catch{}for(let[n,s]of this.instancesDeferred.entries()){let i=this.normalizeInstanceIdentifier(n);try{let o=this.getOrInitializeService({instanceIdentifier:i});s.resolve(o)}catch{}}}}clearInstance(e=N){this.instancesDeferred.delete(e),this.instancesOptions.delete(e),this.instances.delete(e)}async delete(){let e=Array.from(this.instances.values());await Promise.all([...e.filter(n=>"INTERNAL"in n).map(n=>n.INTERNAL.delete()),...e.filter(n=>"_delete"in n).map(n=>n._delete())])}isComponentSet(){return this.component!=null}isInitialized(e=N){return this.instances.has(e)}getOptions(e=N){return this.instancesOptions.get(e)||{}}initialize(e={}){let{options:n={}}=e,s=this.normalizeInstanceIdentifier(e.instanceIdentifier);if(this.isInitialized(s))throw Error(`${this.name}(${s}) has already been initialized`);if(!this.isComponentSet())throw Error(`Component ${this.name} has not been registered yet`);let i=this.getOrInitializeService({instanceIdentifier:s,options:n});for(let[o,r]of this.instancesDeferred.entries()){let a=this.normalizeInstanceIdentifier(o);s===a&&r.resolve(i)}return i}onInit(e,n){let s=this.normalizeInstanceIdentifier(n),i=this.onInitCallbacks.get(s)??new Set;i.add(e),this.onInitCallbacks.set(s,i);let o=this.instances.get(s);return o&&e(o,s),()=>{i.delete(e)}}invokeOnInitCallbacks(e,n){let s=this.onInitCallbacks.get(n);if(s)for(let i of s)try{i(e,n)}catch{}}getOrInitializeService({instanceIdentifier:e,options:n={}}){let s=this.instances.get(e);if(!s&&this.component&&(s=this.component.instanceFactory(this.container,{instanceIdentifier:_n(e),options:n}),this.instances.set(e,s),this.instancesOptions.set(e,n),this.invokeOnInitCallbacks(s,e),this.component.onInstanceCreated))try{this.component.onInstanceCreated(this.container,e,s)}catch{}return s||null}normalizeInstanceIdentifier(e=N){return this.component?this.component.multipleInstances?e:N:e}shouldAutoInitialize(){return!!this.component&&this.component.instantiationMode!=="EXPLICIT"}};function _n(t){return t===N?void 0:t}function yn(t){return t.instantiationMode==="EAGER"}var X=class{constructor(e){this.name=e,this.providers=new Map}addComponent(e){let n=this.getProvider(e.name);if(n.isComponentSet())throw new Error(`Component ${e.name} has already been registered with ${this.name}`);n.setComponent(e)}addOrOverwriteComponent(e){this.getProvider(e.name).isComponentSet()&&this.providers.delete(e.name),this.addComponent(e)}getProvider(e){if(this.providers.has(e))return this.providers.get(e);let n=new me(e,this);return this.providers.set(e,n),n}getProviders(){return Array.from(this.providers.values())}};var wn=[],f;(function(t){t[t.DEBUG=0]="DEBUG",t[t.VERBOSE=1]="VERBOSE",t[t.INFO=2]="INFO",t[t.WARN=3]="WARN",t[t.ERROR=4]="ERROR",t[t.SILENT=5]="SILENT"})(f||(f={}));var An={debug:f.DEBUG,verbose:f.VERBOSE,info:f.INFO,warn:f.WARN,error:f.ERROR,silent:f.SILENT},Sn=f.INFO,Cn={[f.DEBUG]:"log",[f.VERBOSE]:"log",[f.INFO]:"info",[f.WARN]:"warn",[f.ERROR]:"error"},Tn=(t,e,...n)=>{if(e<t.logLevel)return;let s=new Date().toISOString(),i=Cn[e];if(i)console[i](`[${s}]  ${t.name}:`,...n);else throw new Error(`Attempted to log a message with an invalid logType (value: ${e})`)},R=class{constructor(e){this.name=e,this._logLevel=Sn,this._logHandler=Tn,this._userLogHandler=null,wn.push(this)}get logLevel(){return this._logLevel}set logLevel(e){if(!(e in f))throw new TypeError(`Invalid value "${e}" assigned to \`logLevel\``);this._logLevel=e}setLogLevel(e){this._logLevel=typeof e=="string"?An[e]:e}get logHandler(){return this._logHandler}set logHandler(e){if(typeof e!="function")throw new TypeError("Value assigned to `logHandler` must be a function");this._logHandler=e}get userLogHandler(){return this._userLogHandler}set userLogHandler(e){this._userLogHandler=e}debug(...e){this._userLogHandler&&this._userLogHandler(this,f.DEBUG,...e),this._logHandler(this,f.DEBUG,...e)}log(...e){this._userLogHandler&&this._userLogHandler(this,f.VERBOSE,...e),this._logHandler(this,f.VERBOSE,...e)}info(...e){this._userLogHandler&&this._userLogHandler(this,f.INFO,...e),this._logHandler(this,f.INFO,...e)}warn(...e){this._userLogHandler&&this._userLogHandler(this,f.WARN,...e),this._logHandler(this,f.WARN,...e)}error(...e){this._userLogHandler&&this._userLogHandler(this,f.ERROR,...e),this._logHandler(this,f.ERROR,...e)}};var Rn=(t,e)=>e.some(n=>t instanceof n),rt,at;function On(){return rt||(rt=[IDBDatabase,IDBObjectStore,IDBIndex,IDBCursor,IDBTransaction])}function In(){return at||(at=[IDBCursor.prototype.advance,IDBCursor.prototype.continue,IDBCursor.prototype.continuePrimaryKey])}var ct=new WeakMap,Ee=new WeakMap,lt=new WeakMap,ge=new WeakMap,_e=new WeakMap;function vn(t){let e=new Promise((n,s)=>{let i=()=>{t.removeEventListener("success",o),t.removeEventListener("error",r)},o=()=>{n(A(t.result)),i()},r=()=>{s(t.error),i()};t.addEventListener("success",o),t.addEventListener("error",r)});return e.then(n=>{n instanceof IDBCursor&&ct.set(n,t)}).catch(()=>{}),_e.set(e,t),e}function Dn(t){if(Ee.has(t))return;let e=new Promise((n,s)=>{let i=()=>{t.removeEventListener("complete",o),t.removeEventListener("error",r),t.removeEventListener("abort",r)},o=()=>{n(),i()},r=()=>{s(t.error||new DOMException("AbortError","AbortError")),i()};t.addEventListener("complete",o),t.addEventListener("error",r),t.addEventListener("abort",r)});Ee.set(t,e)}var be={get(t,e,n){if(t instanceof IDBTransaction){if(e==="done")return Ee.get(t);if(e==="objectStoreNames")return t.objectStoreNames||lt.get(t);if(e==="store")return n.objectStoreNames[1]?void 0:n.objectStore(n.objectStoreNames[0])}return A(t[e])},set(t,e,n){return t[e]=n,!0},has(t,e){return t instanceof IDBTransaction&&(e==="done"||e==="store")?!0:e in t}};function ut(t){be=t(be)}function kn(t){return t===IDBDatabase.prototype.transaction&&!("objectStoreNames"in IDBTransaction.prototype)?function(e,...n){let s=t.call(Q(this),e,...n);return lt.set(s,e.sort?e.sort():[e]),A(s)}:In().includes(t)?function(...e){return t.apply(Q(this),e),A(ct.get(this))}:function(...e){return A(t.apply(Q(this),e))}}function Nn(t){return typeof t=="function"?kn(t):(t instanceof IDBTransaction&&Dn(t),Rn(t,On())?new Proxy(t,be):t)}function A(t){if(t instanceof IDBRequest)return vn(t);if(ge.has(t))return ge.get(t);let e=Nn(t);return e!==t&&(ge.set(t,e),_e.set(e,t)),e}var Q=t=>_e.get(t);function ft(t,e,{blocked:n,upgrade:s,blocking:i,terminated:o}={}){let r=indexedDB.open(t,e),a=A(r);return s&&r.addEventListener("upgradeneeded",c=>{s(A(r.result),c.oldVersion,c.newVersion,A(r.transaction),c)}),n&&r.addEventListener("blocked",c=>n(c.oldVersion,c.newVersion,c)),a.then(c=>{o&&c.addEventListener("close",()=>o()),i&&c.addEventListener("versionchange",d=>i(d.oldVersion,d.newVersion,d))}).catch(()=>{}),a}var Ln=["get","getKey","getAll","getAllKeys","count"],Pn=["put","add","delete","clear"],ye=new Map;function dt(t,e){if(!(t instanceof IDBDatabase&&!(e in t)&&typeof e=="string"))return;if(ye.get(e))return ye.get(e);let n=e.replace(/FromIndex$/,""),s=e!==n,i=Pn.includes(n);if(!(n in(s?IDBIndex:IDBObjectStore).prototype)||!(i||Ln.includes(n)))return;let o=async function(r,...a){let c=this.transaction(r,i?"readwrite":"readonly"),d=c.store;return s&&(d=d.index(a.shift())),(await Promise.all([d[n](...a),i&&c.done]))[0]};return ye.set(e,o),o}ut(t=>({...t,get:(e,n,s)=>dt(e,n)||t.get(e,n,s),has:(e,n)=>!!dt(e,n)||t.has(e,n)}));var Ae=class{constructor(e){this.container=e}getPlatformInfoString(){return this.container.getProviders().map(n=>{if(Mn(n)){let s=n.getImmediate();return`${s.library}/${s.version}`}else return null}).filter(n=>n).join(" ")}};function Mn(t){return t.getComponent()?.type==="VERSION"}var Se="@firebase/app",ht="0.16.6";var T=new R("@firebase/app"),xn="@firebase/app-compat",Un="@firebase/analytics-compat",Fn="@firebase/analytics",Bn="@firebase/app-check-compat",$n="@firebase/app-check",Hn="@firebase/auth",Gn="@firebase/auth-compat",Vn="@firebase/crashlytics",jn="@firebase/database",Wn="@firebase/data-connect",zn="@firebase/database-compat",Kn="@firebase/functions",qn="@firebase/functions-compat",Yn="@firebase/installations",Jn="@firebase/installations-compat",Xn="@firebase/messaging",Qn="@firebase/messaging-compat",Zn="@firebase/performance",es="@firebase/performance-compat",ts="@firebase/remote-config",ns="@firebase/remote-config-compat",ss="@firebase/storage",is="@firebase/storage-compat",os="@firebase/firestore",rs="@firebase/ai",as="@firebase/firestore-compat",cs="firebase";var Ce="[DEFAULT]",ls={[Se]:"fire-core",[xn]:"fire-core-compat",[Fn]:"fire-analytics",[Un]:"fire-analytics-compat",[$n]:"fire-app-check",[Bn]:"fire-app-check-compat",[Hn]:"fire-auth",[Gn]:"fire-auth-compat",[Vn]:"fire-cls",[jn]:"fire-rtdb",[Wn]:"fire-data-connect",[zn]:"fire-rtdb-compat",[Kn]:"fire-fn",[qn]:"fire-fn-compat",[Yn]:"fire-iid",[Jn]:"fire-iid-compat",[Xn]:"fire-fcm",[Qn]:"fire-fcm-compat",[Zn]:"fire-perf",[es]:"fire-perf-compat",[ts]:"fire-rc",[ns]:"fire-rc-compat",[ss]:"fire-gcs",[is]:"fire-gcs-compat",[os]:"fire-fst",[as]:"fire-fst-compat",[rs]:"fire-vertex","fire-js":"fire-js",[cs]:"fire-js-all"};var Z=new Map,us=new Map,Te=new Map;function pt(t,e){try{t.container.addComponent(e)}catch(n){T.debug(`Component ${e.name} failed to register with FirebaseApp ${t.name}`,n)}}function I(t){let e=t.name;if(Te.has(e))return T.debug(`There were multiple attempts to register component ${e}.`),!1;Te.set(e,t);for(let n of Z.values())pt(n,t);for(let n of us.values())pt(n,t);return!0}function H(t,e){let n=t.container.getProvider("heartbeat").getImmediate({optional:!0});return n&&n.triggerHeartbeat(),t.container.getProvider(e)}function bt(t){return t==null?!1:t.settings!==void 0}var ds={"no-app":"No Firebase App '{$appName}' has been created - call initializeApp() first","bad-app-name":"Illegal App name: '{$appName}'","duplicate-app":"Firebase App named '{$appName}' already exists with different {$mismatchedParam}. Existing: '{$oldValue}'. New: '{$newValue}'.","app-deleted":"Firebase App named '{$appName}' already deleted","server-app-deleted":"Firebase Server App has been deleted","no-options":"Need to provide options, when not being deployed to hosting via source.","invalid-app-argument":"firebase.{$appName}() takes either no argument or a Firebase App instance.","invalid-log-argument":"First argument to `onLog` must be null or a function.","idb-open":"Error thrown when opening IndexedDB. Original error: {$originalErrorMessage}.","idb-get":"Error thrown when reading from IndexedDB. Original error: {$originalErrorMessage}.","idb-set":"Error thrown when writing to IndexedDB. Original error: {$originalErrorMessage}.","idb-delete":"Error thrown when deleting from IndexedDB. Original error: {$originalErrorMessage}.","finalization-registry-not-supported":"FirebaseServerApp deleteOnDeref field defined but the JS runtime does not support FinalizationRegistry.","invalid-server-app-environment":"FirebaseServerApp is not for use in browser environments."},C=new k("app","Firebase",ds);var Re=class{constructor(e,n,s){this._isDeleted=!1,this._options={...e},this._config={...n},this._name=n.name,this._automaticDataCollectionEnabled=n.automaticDataCollectionEnabled,this._container=s,this.container.addComponent(new y("app",()=>this,"PUBLIC"))}get automaticDataCollectionEnabled(){return this.checkDestroyed(),this._automaticDataCollectionEnabled}set automaticDataCollectionEnabled(e){this.checkDestroyed(),this._automaticDataCollectionEnabled=e}get name(){return this.checkDestroyed(),this._name}get options(){return this.checkDestroyed(),this._options}get config(){return this.checkDestroyed(),this._config}get container(){return this._container}get isDeleted(){return this._isDeleted}set isDeleted(e){this._isDeleted=e}checkDestroyed(){if(this.isDeleted)throw C.create("app-deleted",{appName:this._name})}};function ve(t,e={}){let n=t;typeof e!="object"&&(e={name:e});let s={name:Ce,automaticDataCollectionEnabled:!0,...e},i=s.name;if(typeof i!="string"||!i)throw C.create("bad-app-name",{appName:String(i)});if(n||(n=pe()),!n)throw C.create("no-options");let o=Z.get(i);if(o)if(Y(n,o.options)){if(Y(s,o.config))return o;throw C.create("duplicate-app",{appName:i,mismatchedParam:"config",oldValue:JSON.stringify(o.config),newValue:JSON.stringify(s)})}else throw C.create("duplicate-app",{appName:i,mismatchedParam:"options",oldValue:JSON.stringify(o.options),newValue:JSON.stringify(n)});let r=new X(i);for(let c of Te.values())r.addComponent(c);let a=new Re(n,s,r);return Z.set(i,a),a}function ee(t=Ce){let e=Z.get(t);if(!e&&t===Ce&&pe())return ve();if(!e)throw C.create("no-app",{appName:t});return e}function O(t,e,n){let s=ls[t]??t;n&&(s+=`-${n}`);let i=s.match(/\s|\//),o=e.match(/\s|\//);if(i||o){let r=[`Unable to register library "${s}" with version "${e}":`];i&&r.push(`library name "${s}" contains illegal characters (whitespace or "/")`),i&&o&&r.push("and"),o&&r.push(`version name "${e}" contains illegal characters (whitespace or "/")`),T.warn(r.join(" "));return}I(new y(`${s}-version`,()=>({library:s,version:e}),"VERSION"))}var fs="firebase-heartbeat-database",hs=1,$="firebase-heartbeat-store",we=null;function _t(){return we||(we=ft(fs,hs,{upgrade:(t,e)=>{switch(e){case 0:try{t.createObjectStore($)}catch(n){console.warn(n)}}}}).catch(t=>{throw C.create("idb-open",{originalErrorMessage:t.message})})),we}async function ps(t){try{let n=(await _t()).transaction($),s=await n.objectStore($).get(yt(t));return await n.done,s}catch(e){if(e instanceof S)T.warn(e.message);else{let n=C.create("idb-get",{originalErrorMessage:e?.message});T.warn(n.message)}}}async function mt(t,e){try{let s=(await _t()).transaction($,"readwrite");await s.objectStore($).put(e,yt(t)),await s.done}catch(n){if(n instanceof S)T.warn(n.message);else{let s=C.create("idb-set",{originalErrorMessage:n?.message});T.warn(s.message)}}}function yt(t){return`${t.name}!${t.options.appId}`}var ms=1024,gs=30,Oe=class{constructor(e){this.container=e,this._heartbeatsCache=null;let n=this.container.getProvider("app").getImmediate();this._storage=new Ie(n),this._heartbeatsCachePromise=this._storage.read().then(s=>(this._heartbeatsCache=s,s))}async triggerHeartbeat(){try{let n=this.container.getProvider("platform-logger").getImmediate().getPlatformInfoString(),s=gt();if(this._heartbeatsCache?.heartbeats==null&&(this._heartbeatsCache=await this._heartbeatsCachePromise,this._heartbeatsCache?.heartbeats==null)||this._heartbeatsCache.lastSentHeartbeatDate===s||this._heartbeatsCache.heartbeats.some(i=>i.date===s))return;if(this._heartbeatsCache.heartbeats.push({date:s,agent:n}),this._heartbeatsCache.heartbeats.length>gs){let i=bs(this._heartbeatsCache.heartbeats);this._heartbeatsCache.heartbeats.splice(i,1)}return this._storage.overwrite(this._heartbeatsCache)}catch(e){T.warn(e)}}async getHeartbeatsHeader(){try{if(this._heartbeatsCache===null&&await this._heartbeatsCachePromise,this._heartbeatsCache?.heartbeats==null||this._heartbeatsCache.heartbeats.length===0)return"";let e=gt(),{heartbeatsToSend:n,unsentEntries:s}=Es(this._heartbeatsCache.heartbeats),i=he(JSON.stringify({version:2,heartbeats:n}));return this._heartbeatsCache.lastSentHeartbeatDate=e,s.length>0?(this._heartbeatsCache.heartbeats=s,await this._storage.overwrite(this._heartbeatsCache)):(this._heartbeatsCache.heartbeats=[],this._storage.overwrite(this._heartbeatsCache)),i}catch(e){return T.warn(e),""}}};function gt(){return new Date().toISOString().substring(0,10)}function Es(t,e=ms){let n=[],s=t.slice();for(let i of t){let o=n.find(r=>r.agent===i.agent);if(o){if(o.dates.push(i.date),Et(n)>e){o.dates.pop();break}}else if(n.push({agent:i.agent,dates:[i.date]}),Et(n)>e){n.pop();break}s=s.slice(1)}return{heartbeatsToSend:n,unsentEntries:s}}var Ie=class{constructor(e){this.app=e,this._canUseIndexedDBPromise=this.runIndexedDBEnvironmentCheck()}async runIndexedDBEnvironmentCheck(){return B()?it().then(()=>!0).catch(()=>!1):!1}async read(){if(await this._canUseIndexedDBPromise){let n=await ps(this.app);return n?.heartbeats?n:{heartbeats:[]}}else return{heartbeats:[]}}async overwrite(e){if(await this._canUseIndexedDBPromise){let s=await this.read();return mt(this.app,{lastSentHeartbeatDate:e.lastSentHeartbeatDate??s.lastSentHeartbeatDate,heartbeats:e.heartbeats})}else return}async add(e){if(await this._canUseIndexedDBPromise){let s=await this.read();return mt(this.app,{lastSentHeartbeatDate:e.lastSentHeartbeatDate??s.lastSentHeartbeatDate,heartbeats:[...s.heartbeats,...e.heartbeats]})}else return}};function Et(t){return he(JSON.stringify({version:2,heartbeats:t})).length}function bs(t){if(t.length===0)return-1;let e=0,n=t[0].date;for(let s=1;s<t.length;s++)t[s].date<n&&(n=t[s].date,e=s);return e}function _s(t){I(new y("platform-logger",e=>new Ae(e),"PRIVATE")),I(new y("heartbeat",e=>new Oe(e),"PRIVATE")),O(Se,ht,t),O(Se,ht,"esm2020"),O("fire-js","")}_s("");var Ne=new Map,Rt={activated:!1,tokenObservers:[]},ys={initialized:!1,enabled:!1};function p(t){return Ne.get(t)||{...Rt}}function ws(t,e){return Ne.set(t,e),Ne.get(t)}function oe(){return ys}var Ot="https://content-firebaseappcheck.googleapis.com/v1";var As="exchangeRecaptchaEnterpriseToken",Ss="exchangeDebugToken",wt={RETRIAL_MIN_WAIT:30*1e3,RETRIAL_MAX_WAIT:960*1e3},Cs=1440*60*1e3;var Le=class{constructor(e,n,s,i,o){if(this.operation=e,this.retryPolicy=n,this.getWaitDuration=s,this.lowerBound=i,this.upperBound=o,this.pending=null,this.nextErrorWaitInterval=i,i>o)throw new Error("Proactive refresh lower bound greater than upper bound!")}start(){this.nextErrorWaitInterval=this.lowerBound,this.process(!0).catch(()=>{})}stop(){this.pending&&(this.pending.reject("cancelled"),this.pending=null)}isRunning(){return!!this.pending}async process(e){this.stop();try{this.pending=new w,this.pending.promise.catch(n=>{}),await Ts(this.getNextRun(e)),this.pending.resolve(),await this.pending.promise,this.pending=new w,this.pending.promise.catch(n=>{}),await this.operation(),this.pending.resolve(),await this.pending.promise,this.process(!0).catch(()=>{})}catch(n){this.retryPolicy(n)?this.process(!1).catch(()=>{}):this.stop()}}getNextRun(e){if(e)return this.nextErrorWaitInterval=this.lowerBound,this.getWaitDuration();{let n=this.nextErrorWaitInterval;return this.nextErrorWaitInterval*=2,this.nextErrorWaitInterval>this.upperBound&&(this.nextErrorWaitInterval=this.upperBound),n}}};function Ts(t){return new Promise(e=>{setTimeout(e,t)})}var Rs={"already-initialized":"You have already called initializeAppCheck() for FirebaseApp {$appName} with different options. To avoid this error, call initializeAppCheck() with the same options as when it was originally called. This will return the already initialized instance.","use-before-activation":"App Check is being used before initializeAppCheck() is called for FirebaseApp {$appName}. Call initializeAppCheck() before instantiating other Firebase services.","fetch-network-error":"Fetch failed to connect to a network. Check Internet connection. Original error: {$originalErrorMessage}.","fetch-parse-error":"Fetch client could not parse response. Original error: {$originalErrorMessage}.","fetch-status-error":"Fetch server returned an HTTP error status. HTTP status: {$httpStatus}.","storage-open":"Error thrown when opening storage. Original error: {$originalErrorMessage}.","storage-get":"Error thrown when reading from storage. Original error: {$originalErrorMessage}.","storage-set":"Error thrown when writing to storage. Original error: {$originalErrorMessage}.","recaptcha-error":"ReCAPTCHA error.","initial-throttle":"{$httpStatus} error. Attempts allowed again after {$time}",throttled:"Requests throttled due to previous {$httpStatus} error. Attempts allowed again after {$time}"},E=new k("appCheck","AppCheck",Rs);function At(t=!1){return t?self.grecaptcha?.enterprise:self.grecaptcha}function Me(t){if(!p(t).activated)throw E.create("use-before-activation",{appName:t.name})}function It(t){let e=Math.round(t/1e3),n=Math.floor(e/(3600*24)),s=Math.floor((e-n*3600*24)/3600),i=Math.floor((e-n*3600*24-s*3600)/60),o=e-n*3600*24-s*3600-i*60,r="";return n&&(r+=te(n)+"d:"),s&&(r+=te(s)+"h:"),r+=te(i)+"m:"+te(o)+"s",r}function te(t){return t===0?"00":t>=10?t.toString():"0"+t}async function xe({url:t,body:e},n){let s={"Content-Type":"application/json"},i=n.getImmediate({optional:!0});if(i){let g=await i.getHeartbeatsHeader();g&&(s["X-Firebase-Client"]=g)}let o={method:"POST",body:JSON.stringify(e),headers:s},r;try{r=await fetch(t,o)}catch(g){throw E.create("fetch-network-error",{originalErrorMessage:g?.message})}if(r.status!==200)throw E.create("fetch-status-error",{httpStatus:r.status});let a;try{a=await r.json()}catch(g){throw E.create("fetch-parse-error",{originalErrorMessage:g?.message})}let c=a.ttl.match(/^([\d.]+)(s)$/);if(!c||!c[2]||isNaN(Number(c[1])))throw E.create("fetch-parse-error",{originalErrorMessage:`ttl field (timeToLive) is not in standard Protobuf Duration format: ${a.ttl}`});let d=Number(c[1])*1e3,_=Date.now();return{token:a.token,expireTimeMillis:_+d,issuedAtTimeMillis:_}}function Os(t,e){let{projectId:n,appId:s,apiKey:i}=t.options;return{url:`${Ot}/projects/${n}/apps/${s}:${As}?key=${i}`,body:{recaptcha_enterprise_token:e}}}function vt(t,e){let{projectId:n,appId:s,apiKey:i}=t.options;return{url:`${Ot}/projects/${n}/apps/${s}:${Ss}?key=${i}`,body:{debug_token:e}}}var Is="firebase-app-check-database",vs=1,G="firebase-app-check-store",Dt="debug-token",ne=null;function kt(){return ne||(ne=new Promise((t,e)=>{try{let n=indexedDB.open(Is,vs);n.onsuccess=s=>{t(s.target.result)},n.onerror=s=>{e(E.create("storage-open",{originalErrorMessage:s.target.error?.message}))},n.onupgradeneeded=s=>{let i=s.target.result;switch(s.oldVersion){case 0:i.createObjectStore(G,{keyPath:"compositeKey"})}}}catch(n){e(E.create("storage-open",{originalErrorMessage:n?.message}))}}),ne)}function Ds(t){return Lt(Pt(t))}function ks(t,e){return Nt(Pt(t),e)}function Ns(t){return Nt(Dt,t)}function Ls(){return Lt(Dt)}async function Nt(t,e){let s=(await kt()).transaction(G,"readwrite"),o=s.objectStore(G).put({compositeKey:t,value:e});return new Promise((r,a)=>{o.onsuccess=c=>{r()},s.onerror=c=>{a(E.create("storage-set",{originalErrorMessage:c.target.error?.message}))}})}async function Lt(t){let n=(await kt()).transaction(G,"readonly"),i=n.objectStore(G).get(t);return new Promise((o,r)=>{i.onsuccess=a=>{let c=a.target.result;o(c?c.value:void 0)},n.onerror=a=>{r(E.create("storage-get",{originalErrorMessage:a.target.error?.message}))}})}function Pt(t){return`${t.options.appId}-${t.name}`}var v=new R("@firebase/app-check");async function Ps(t){if(B()){let e;try{e=await Ds(t)}catch(n){v.warn(`Failed to read token from IndexedDB. Error: ${n}`)}return e}}function De(t,e){return B()?ks(t,e).catch(n=>{v.warn(`Failed to write token to IndexedDB. Error: ${n}`)}):Promise.resolve()}async function Ms(t){let e;try{e=await Ls()}catch{}if(e)return e;{let n=crypto.randomUUID(),s=`To use this token for app debugging, register it with your project.

Firebase App Check debug token: ${n}

`,i=t?.options.appId,o=t?.options.projectId;return o&&i?s+=`You can do so in the Firebase Console:
https://console.firebase.google.com/project/${o}/appcheck/apps?selectedAppId=${i}

Or using the Firebase CLI:
firebase appcheck:debugtokens:create ${n} --project ${o} --app ${i}

`:s+=`You will need to add it to your app's App Check settings in the Firebase Console for it to work.

`,s+=`Note: To keep your project secure, please revoke and delete this token using the
Firebase Console or the CLI (\`firebase appcheck:debugtokens:delete\`) when you finish debugging.

Warning: This debug token is a secret and should not be shared or uploaded to source code.

Debug Token Guide: https://firebase.google.com/docs/app-check/web/debug-provider
Firebase CLI install instructions: https://firebase.google.com/docs/cli
`,console.log(s),Ns(n).catch(r=>v.warn(`Failed to persist debug token to IndexedDB. Error: ${r}`)),n}}function Ue(){return oe().enabled}async function Fe(){let t=oe();if(t.enabled&&t.token)return t.token.promise;throw Error(`
            Can't get debug token in production mode.
        `)}function xs(t){let e=F(),n=oe();if(n.initialized=!0,typeof e.FIREBASE_APPCHECK_DEBUG_TOKEN!="string"&&e.FIREBASE_APPCHECK_DEBUG_TOKEN!==!0)return;n.enabled=!0;let s=new w;n.token=s,typeof e.FIREBASE_APPCHECK_DEBUG_TOKEN=="string"?s.resolve(e.FIREBASE_APPCHECK_DEBUG_TOKEN):s.resolve(Ms(t))}var Us={error:"UNKNOWN_ERROR"};function Fs(t){return K.encodeString(JSON.stringify(t),!1)}async function se(t,e=!1,n=!1){let s=t.app;Me(s);let i=p(s),o=i.token,r;if(o&&!P(o)&&(i.token=void 0,o=void 0),!o){let d=await i.cachedTokenPromise;d&&(P(d)?o=d:await De(s,void 0))}if(!e&&o&&P(o))return{token:o.token};let a=!1;if(Ue())try{let d=await Fe();i.exchangeTokenPromise||(i.exchangeTokenPromise=xe(vt(s,d),t.heartbeatServiceProvider).finally(()=>{i.exchangeTokenPromise=void 0}),a=!0);let _=await i.exchangeTokenPromise;return await De(s,_),i.token=_,{token:_.token}}catch(d){return d.code==="appCheck/throttled"||d.code==="appCheck/initial-throttle"?v.warn(d.message):n&&v.error(d),ke(d)}try{i.exchangeTokenPromise||(i.exchangeTokenPromise=i.provider.getToken().finally(()=>{i.exchangeTokenPromise=void 0}),a=!0),o=await p(s).exchangeTokenPromise}catch(d){d.code==="appCheck/throttled"||d.code==="appCheck/initial-throttle"?v.warn(d.message):n&&v.error(d),r=d}let c;return o?r?P(o)?c={token:o.token,internalError:r}:c=ke(r):(c={token:o.token},i.token=o,await De(s,o)):c=ke(r),a&&Ut(s,c),c}async function Bs(t){let e=t.app;Me(e);let{provider:n}=p(e);if(Ue()){let s=await Fe(),i=vt(e,s);i.body.limited_use=!0;let{token:o}=await xe(i,t.heartbeatServiceProvider);return{token:o}}else{let{token:s}=await n.getToken(!0);return{token:s}}}function Mt(t,e,n,s){let{app:i}=t,o=p(i),r={next:n,error:s,type:e};if(o.tokenObservers=[...o.tokenObservers,r],o.token&&P(o.token)){let a=o.token;Promise.resolve().then(()=>{n({token:a.token}),St(t)}).catch(()=>{})}o.cachedTokenPromise.then(()=>St(t))}function xt(t,e){let n=p(t),s=n.tokenObservers.filter(i=>i.next!==e);s.length===0&&n.tokenRefresher&&n.tokenRefresher.isRunning()&&n.tokenRefresher.stop(),n.tokenObservers=s}function St(t){let{app:e}=t,n=p(e),s=n.tokenRefresher;s||(s=$s(t),n.tokenRefresher=s),!s.isRunning()&&n.isTokenAutoRefreshEnabled&&s.start()}function $s(t){let{app:e}=t;return new Le(async()=>{let n=p(e),s;if(n.token?s=await se(t,!0):s=await se(t),s.error)throw s.error;if(s.internalError)throw s.internalError},()=>!0,()=>{let n=p(e);if(n.token){let s=n.token.issuedAtTimeMillis+(n.token.expireTimeMillis-n.token.issuedAtTimeMillis)*.5+3e5,i=n.token.expireTimeMillis-300*1e3;return s=Math.min(s,i),Math.max(0,s-Date.now())}else return 0},wt.RETRIAL_MIN_WAIT,wt.RETRIAL_MAX_WAIT)}function Ut(t,e){let n=p(t).tokenObservers;for(let s of n)try{s.type==="EXTERNAL"&&e.error!=null?s.error(e.error):s.next(e)}catch{}}function P(t){return t.expireTimeMillis-Date.now()>0}function ke(t){return{token:Fs(Us),error:t}}var Pe=class{constructor(e,n){this.app=e,this.heartbeatServiceProvider=n}_delete(){let{tokenObservers:e}=p(this.app);for(let n of e)xt(this.app,n.next);return Promise.resolve()}};function Hs(t,e){return new Pe(t,e)}function Gs(t){return{getToken:e=>se(t,e),getLimitedUseToken:()=>Bs(t),addTokenListener:e=>Mt(t,"INTERNAL",e),removeTokenListener:e=>xt(t.app,e)}}var Vs="@firebase/app-check",js="0.13.1";var Ws="https://www.google.com/recaptcha/enterprise.js";function zs(t,e){let n=new w,s=p(t);s.reCAPTCHAState={initialized:n};let i=Ks(t),o=At(!0);return o?Ct(t,e,o,i,n):Js(()=>{let r=At(!0);if(!r)throw new Error("no recaptcha");Ct(t,e,r,i,n)}),n.promise}function Ct(t,e,n,s,i){n.ready(()=>{Ys(t,e,n,s),i.resolve(n)})}function Ks(t){let e=`fire_app_check_${t.name}`,n=document.createElement("div");return n.id=e,n.style.display="none",document.body.appendChild(n),e}async function qs(t){Me(t);let n=await p(t).reCAPTCHAState.initialized.promise;return new Promise((s,i)=>{let o=p(t).reCAPTCHAState;n.ready(()=>{s(n.execute(o.widgetId,{action:"fire_app_check"}))})})}function Ys(t,e,n,s){let i=n.render(s,{sitekey:e,size:"invisible",callback:()=>{p(t).reCAPTCHAState.succeeded=!0},"error-callback":()=>{p(t).reCAPTCHAState.succeeded=!1}}),o=p(t);o.reCAPTCHAState={...o.reCAPTCHAState,widgetId:i}}function Js(t){let e=document.createElement("script");e.src=Ws+"?render=explicit",e.onload=t,document.head.appendChild(e)}var ie=class t{constructor(e){this._siteKey=e,this._throttleData=null}async getToken(e=!1){Qs(this._throttleData);let n=await qs(this._app).catch(i=>{throw E.create("recaptcha-error")});if(!p(this._app).reCAPTCHAState?.succeeded)throw E.create("recaptcha-error");let s;try{let i=Os(this._app,n);e&&(i.body.limited_use=!0),s=await xe(i,this._heartbeatServiceProvider)}catch(i){throw i.code?.includes("fetch-status-error")?(this._throttleData=Xs(Number(i.customData?.httpStatus),this._throttleData),E.create("initial-throttle",{time:It(this._throttleData.allowRequestsAfter-Date.now()),httpStatus:this._throttleData.httpStatus})):i}return this._throttleData=null,s}initialize(e){this._app=e,this._heartbeatServiceProvider=H(e,"heartbeat"),zs(e,this._siteKey).catch(()=>{})}isEqual(e){return e instanceof t?this._siteKey===e._siteKey:!1}};function Xs(t,e){if(t===404||t===403)return{backoffCount:1,allowRequestsAfter:Date.now()+Cs,httpStatus:t};{let n=e?e.backoffCount:0,s=ot(n,1e3,2);return{backoffCount:n+1,allowRequestsAfter:Date.now()+s,httpStatus:t}}}function Qs(t){if(t&&Date.now()-t.allowRequestsAfter<=0)throw E.create("throttled",{time:It(t.allowRequestsAfter-Date.now()),httpStatus:t.httpStatus})}function Ft(t=ee(),e){t=J(t);let n=H(t,"app-check");if(oe().initialized||xs(t),Ue()&&Fe().then(i=>{console.log(`Firebase App Check debug token: ${i}`)}),n.isInitialized()){let i=n.getImmediate(),o=n.getOptions();if(o&&!!o.isTokenAutoRefreshEnabled==!!e.isTokenAutoRefreshEnabled&&o.provider?.isEqual(e.provider))return i;throw E.create("already-initialized",{appName:t.name})}let s=n.initialize({options:e});return Zs(t,e.provider,e.isTokenAutoRefreshEnabled),p(t).isTokenAutoRefreshEnabled&&Mt(s,"INTERNAL",()=>{}),s}function Zs(t,e,n=!1){let s=ws(t,{...Rt});s.activated=!0,s.provider=e,s.cachedTokenPromise=Ps(t).then(i=>(i&&P(i)&&(s.token=i,Ut(t,{token:i.token})),i)),s.isTokenAutoRefreshEnabled=n&&t.automaticDataCollectionEnabled,!t.automaticDataCollectionEnabled&&n&&v.warn("`isTokenAutoRefreshEnabled` is true but `automaticDataCollectionEnabled` was set to false during `initializeApp()`. This blocks automatic token refresh."),s.provider.initialize(t)}async function Bt(t,e){let n=await se(t,e);if(n.error)throw n.error;if(n.internalError)throw n.internalError;return{token:n.token}}var ei="app-check",Tt="app-check-internal";function ti(){I(new y(ei,t=>{let e=t.getProvider("app").getImmediate(),n=t.getProvider("heartbeat");return Hs(e,n)},"PUBLIC").setInstantiationMode("EXPLICIT").setInstanceCreatedCallback((t,e,n)=>{t.getProvider(Tt).initialize()})),I(new y(Tt,t=>{let e=t.getProvider("app-check").getImmediate();return Gs(e)},"PUBLIC").setInstantiationMode("EXPLICIT")),O(Vs,js)}ti();var $t="@firebase/ai",Ht="3.1.0";var x="AI",ni="global",si="firebasevertexai.googleapis.com",re="v1beta";var Ji=180*1e3;var l=class t extends S{constructor(e,n,s){let i=x,o=`${i}/${e}`,r=`${i}: ${n} (${o})`;super(e,r),this.code=e,this.customErrorData=s,Error.captureStackTrace&&Error.captureStackTrace(this,t),Object.setPrototypeOf(this,t.prototype),this.toString=()=>r}};var m={STOP:"STOP",MAX_TOKENS:"MAX_TOKENS",SAFETY:"SAFETY",RECITATION:"RECITATION",OTHER:"OTHER",BLOCKLIST:"BLOCKLIST",PROHIBITED_CONTENT:"PROHIBITED_CONTENT",SPII:"SPII",MALFORMED_FUNCTION_CALL:"MALFORMED_FUNCTION_CALL",IMAGE_SAFETY:"IMAGE_SAFETY",IMAGE_PROHIBITED_CONTENT:"IMAGE_PROHIBITED_CONTENT",IMAGE_OTHER:"IMAGE_OTHER",NO_IMAGE:"NO_IMAGE",IMAGE_RECITATION:"IMAGE_RECITATION",LANGUAGE:"LANGUAGE",UNEXPECTED_TOOL_CALL:"UNEXPECTED_TOOL_CALL",TOO_MANY_TOOL_CALLS:"TOO_MANY_TOOL_CALLS",MISSING_THOUGHT_SIGNATURE:"MISSING_THOUGHT_SIGNATURE",MALFORMED_RESPONSE:"MALFORMED_RESPONSE"};var Vt={TEXT:"TEXT",IMAGE:"IMAGE",AUDIO:"AUDIO"},Gt={PREFER_ON_DEVICE:"prefer_on_device",ONLY_ON_DEVICE:"only_on_device",ONLY_IN_CLOUD:"only_in_cloud",PREFER_IN_CLOUD:"prefer_in_cloud"};var M={SERVER_CONTENT:"serverContent",TOOL_CALL:"toolCall",TOOL_CALL_CANCELLATION:"toolCallCancellation",GOING_AWAY_NOTICE:"goingAwayNotice",SESSION_RESUMPTION_UPDATE:"sessionResumptionUpdate"};var u={ERROR:"error",REQUEST_ERROR:"request-error",RESPONSE_ERROR:"response-error",FETCH_ERROR:"fetch-error",SESSION_CLOSED:"session-closed",INVALID_CONTENT:"invalid-content",API_NOT_ENABLED:"api-not-enabled",ALREADY_INITIALIZED:"already-initialized",INVALID_SCHEMA:"invalid-schema",NO_API_KEY:"no-api-key",NO_APP_ID:"no-app-id",NO_MODEL:"no-model",NO_PROJECT_ID:"no-project-id",PARSE_FAILED:"parse-failed",UNSUPPORTED:"unsupported"};var qe={AGENT_PLATFORM:"AGENT_PLATFORM",GOOGLE_AI:"GOOGLE_AI"};var ae=class{constructor(e){this.backendType=e}},L=class extends ae{constructor(){super(qe.GOOGLE_AI)}_getModelPath(e,n){return`/${re}/projects/${e}/${n}`}_getTemplatePath(e,n){return`/${re}/projects/${e}/templates/${n}`}},U=class extends ae{constructor(e){super(qe.AGENT_PLATFORM),this.location=ni,e&&(this.location=e)}_getModelPath(e,n){return`/${re}/projects/${e}/locations/${this.location}/${n}`}_getTemplatePath(e,n){return`/${re}/projects/${e}/locations/${this.location}/templates/${n}`}};function ii(t){if(t instanceof L)return`${x}/googleai`;if(t instanceof U)return`${x}/agentplatform/${t.location}`;throw new l(u.ERROR,`Invalid backend: ${JSON.stringify(t.backendType)}`)}function oi(t){let e=t.split("/");if(e[0]!==x)throw new l(u.ERROR,`Invalid instance identifier, unknown prefix '${e[0]}'`);switch(e[1]){case"agentplatform":let s=e[2];if(!s)throw new l(u.ERROR,`Invalid instance identifier, unknown location '${t}'`);return new U(s);case"googleai":return new L;default:throw new l(u.ERROR,`Invalid instance identifier string: '${t}'`)}}var b=new R("@firebase/ai"),D;(function(t){t.UNAVAILABLE="unavailable",t.DOWNLOADABLE="downloadable",t.DOWNLOADING="downloading",t.AVAILABLE="available"})(D||(D={}));var jt={type:"text",languages:["en"]},Be=[jt,{type:"image"}],$e=[jt],ce=class t{constructor(e,n,s){this.languageModelProvider=e,this.mode=n,this.downloadPromise=null,this.onDeviceParams={createOptions:{expectedInputs:Be,expectedOutputs:$e}},s&&(this.onDeviceParams=s,this.onDeviceParams.createOptions?(this.onDeviceParams.createOptions.expectedInputs||(this.onDeviceParams.createOptions.expectedInputs=Be),this.onDeviceParams.createOptions.expectedOutputs||(this.onDeviceParams.createOptions.expectedOutputs=$e)):this.onDeviceParams.createOptions={expectedInputs:Be,expectedOutputs:$e})}async isAvailable(e){if(!this.mode)return b.debug("On-device inference unavailable because mode is undefined."),!1;if(this.mode===Gt.ONLY_IN_CLOUD)return b.debug('On-device inference unavailable because mode is "only_in_cloud".'),!1;let n=await this.languageModelProvider?.availability(this.onDeviceParams.createOptions);if(this.mode===Gt.ONLY_ON_DEVICE){if(n===D.UNAVAILABLE)throw new l(u.API_NOT_ENABLED,"Local LanguageModel API not available in this environment.");if(n===D.DOWNLOADABLE||n===D.DOWNLOADING){b.debug("Waiting for download of LanguageModel to complete.");try{await this.downloadPromise}catch(s){throw new l(u.ERROR,s.message)}return!0}return!0}return n!==D.AVAILABLE?(b.debug(`On-device inference unavailable because availability is "${n}".`),!1):t.isOnDeviceRequest(e)?!0:(b.debug("On-device inference unavailable because request is incompatible."),!1)}async generateContent(e){let n=await this.createSession(),s=await Promise.all(e.contents.map(t.toLanguageModelMessage)),i=await n.prompt(s,this.onDeviceParams.promptOptions);return t.toResponse(i)}async generateContentStream(e){let n=await this.createSession(),s=await Promise.all(e.contents.map(t.toLanguageModelMessage)),i=n.promptStreaming(s,this.onDeviceParams.promptOptions);return t.toStreamResponse(i)}async countTokens(e){throw new l(u.REQUEST_ERROR,"Count Tokens is not yet available for on-device model.")}static isOnDeviceRequest(e){if(e.contents.length===0)return b.debug("Empty prompt rejected for on-device inference."),!1;for(let n of e.contents){if(n.parts.some(s=>"functionResponse"in s))return b.debug("Content with a function response part rejected for on-device inference."),!1;for(let s of n.parts)if("inlineData"in s&&s.inlineData&&t.SUPPORTED_MIME_TYPES.indexOf(s.inlineData.mimeType)===-1)return b.debug(`Unsupported mime type "${s.inlineData.mimeType}" rejected for on-device inference.`),!1}return!0}async downloadIfAvailable(e){let n=await this.languageModelProvider?.availability(this.onDeviceParams.createOptions);return(n===D.DOWNLOADABLE||n===D.DOWNLOADING)&&this.download(e),n}download(e){if(this.downloadPromise)return;let n={...this.onDeviceParams.createOptions};n&&!n.monitor&&e&&(n.monitor=s=>{s.addEventListener("downloadprogress",i=>{e(i.loaded)})}),this.downloadPromise=this.languageModelProvider?.create(n).finally(()=>{this.downloadPromise=null})}static async toLanguageModelMessage(e){let n=await Promise.all(e.parts.map(t.toLanguageModelMessageContent));return{role:t.toLanguageModelMessageRole(e.role),content:n}}static async toLanguageModelMessageContent(e){if("text"in e&&typeof e.text=="string")return{type:"text",value:e.text};if("inlineData"in e&&e.inlineData){let s=await(await fetch(`data:${e.inlineData.mimeType};base64,${e.inlineData.data}`)).blob();return{type:"image",value:await createImageBitmap(s)}}throw new l(u.REQUEST_ERROR,"Processing of this Part type is not currently supported.")}static toLanguageModelMessageRole(e){return e==="model"?"assistant":"user"}async createSession(){if(!this.languageModelProvider)throw new l(u.UNSUPPORTED,"Chrome AI requested for unsupported browser version.");let e=await this.languageModelProvider.create(this.onDeviceParams.createOptions);return this.oldSession&&this.oldSession.destroy(),this.oldSession=e,e}static toResponse(e){return{json:async()=>({candidates:[{content:{parts:[{text:e}]}}]})}}static toStreamResponse(e){let n=new TextEncoder;return{body:e.pipeThrough(new TransformStream({transform(s,i){let o=JSON.stringify({candidates:[{content:{role:"model",parts:[{text:s}]}}]});i.enqueue(n.encode(`data: ${o}

`))}}))}}};ce.SUPPORTED_MIME_TYPES=["image/jpeg","image/png"];function ri(t,e,n){let i=(e||F()).LanguageModel;if(i&&t)return new ce(i,t,n)}var He=class{constructor(e,n,s,i,o){this.app=e,this.backend=n,this.chromeAdapterFactory=o;let r=i?.getImmediate({optional:!0}),a=s?.getImmediate({optional:!0});this.auth=a||null,this.appCheck=r||null}_delete(){return Promise.resolve()}set options(e){this._options=e}get options(){return this._options}};function ai(t,{instanceIdentifier:e}){if(!e)throw new l(u.ERROR,"AIService instance identifier is undefined.");let n=oi(e),s=t.getProvider("app").getImmediate(),i=t.getProvider("auth-internal"),o=t.getProvider("app-check-internal");return new He(s,n,i,o,ri)}function ci(t){if(t.app?.options?.apiKey)if(t.app?.options?.projectId){if(!t.app?.options?.appId)throw new l(u.NO_APP_ID,'The "appId" field is empty in the local Firebase config. Firebase AI requires this field to contain a valid app ID.')}else throw new l(u.NO_PROJECT_ID,'The "projectId" field is empty in the local Firebase config. Firebase AI requires this field to contain a valid project ID.');else throw new l(u.NO_API_KEY,'The "apiKey" field is empty in the local Firebase config. Firebase AI requires this field to contain a valid API key.');let e={apiKey:t.app.options.apiKey,project:t.app.options.projectId,appId:t.app.options.appId,automaticDataCollectionEnabled:t.app.automaticDataCollectionEnabled,backend:t.backend};if(bt(t.app)&&t.app.settings.appCheckToken){let n=t.app.settings.appCheckToken;e.getAppCheckToken=()=>Promise.resolve({token:n})}else t.appCheck&&(t.options?.useLimitedUseAppCheckTokens?e.getAppCheckToken=()=>t.appCheck.getLimitedUseToken():e.getAppCheckToken=()=>t.appCheck.getToken());return t.auth&&(e.getAuthToken=()=>t.auth.getToken()),e}var Ge=class t{constructor(e,n){this._apiSettings=ci(e),this.model=t.normalizeModelName(n,this._apiSettings.backend.backendType)}static normalizeModelName(e,n){return n===qe.GOOGLE_AI?t.normalizeGoogleAIModelName(e):t.normalizeVertexAIModelName(e)}static normalizeGoogleAIModelName(e){return`models/${e}`}static normalizeVertexAIModelName(e){let n;return e.includes("/")?e.startsWith("models/")?n=`publishers/google/${e}`:n=e:n=`publishers/google/models/${e}`,n}};var Ve=class{constructor(e){this.apiSettings=e}toString(){let e=new URL(`wss://${si}`);e.pathname=this.pathname;let n=new URLSearchParams;return n.set("key",this.apiSettings.apiKey),e.search=n.toString(),e.toString()}get pathname(){return this.apiSettings.backend instanceof U?`ws/google.firebase.vertexai.v1beta.LlmBidiService/BidiGenerateContent/locations/${this.apiSettings.backend.location}`:"ws/google.firebase.vertexai.v1beta.GenerativeService/BidiGenerateContent"}};function le(t){return"type"in t&&t.type?t:t.text!==void 0?{...t,type:"text"}:t.inlineData!==void 0?{...t,type:"inlineData"}:t.functionCall!==void 0?{...t,type:"functionCall"}:t.functionResponse!==void 0?{...t,type:"functionResponse"}:t.fileData!==void 0?{...t,type:"fileData"}:t.executableCode!==void 0?{...t,type:"executableCode"}:t.codeExecutionResult!==void 0?{...t,type:"codeExecutionResult"}:t}var Xi=[m.RECITATION,m.SAFETY,m.BLOCKLIST,m.PROHIBITED_CONTENT,m.SPII,m.MALFORMED_FUNCTION_CALL,m.IMAGE_SAFETY,m.IMAGE_PROHIBITED_CONTENT,m.IMAGE_OTHER,m.NO_IMAGE,m.IMAGE_RECITATION,m.LANGUAGE,m.UNEXPECTED_TOOL_CALL,m.TOO_MANY_TOOL_CALLS,m.MISSING_THOUGHT_SIGNATURE,m.MALFORMED_RESPONSE];function li(t){if(t!=null){if(typeof t=="string")return{role:"system",parts:[{type:"text",text:t}]};if(t.type==="text"||"text"in t&&typeof t.text=="string")return{role:"system",parts:[q(le(t))]};if(t.parts){let e=t.parts.map(n=>q(le(n)));return t.role?{...t,parts:e}:{role:"system",parts:e}}}}function ui(t){let e=[];if(typeof t=="string")e=[{type:"text",text:t}];else for(let n of t)typeof n=="string"?e.push({type:"text",text:n}):e.push(q(le(n)));return di(e)}function di(t){let e={role:"user",parts:[]},n=!1,s=!1;for(let i of t)i.type==="functionResponse"||"functionResponse"in i?s=!0:n=!0,e.parts.push(i);if(n&&s)throw new l(u.INVALID_CONTENT,"Within a single message, FunctionResponse cannot be mixed with other type of Part in the request for sending chat message.");if(!n&&!s)throw new l(u.INVALID_CONTENT,"No Content is provided for sending chat message.");return e}function Wt(t){return t.parts&&Array.isArray(t.parts)?{...t,parts:t.parts.map(Ye)}:t}function Ye(t){let e;if("type"in t){let{type:n,...s}=t;e=s}else e=t;return e.functionResponse&&(e={...e,functionResponse:Wt(e.functionResponse)}),e}function zt(t){return t.parts?{...t,parts:t.parts.map(Ye)}:t}function fi(t){return t==null||typeof t=="string"?t:"parts"in t&&Array.isArray(t.parts)?zt(t):Ye(t)}var Qi=[u.FETCH_ERROR,u.ERROR,u.API_NOT_ENABLED];var je=class{constructor(){if(typeof WebSocket>"u")throw new l(u.UNSUPPORTED,'The WebSocket API is not available in this environment. The "Live" feature is not supported here. It is supported in modern browser windows, Web Workers with WebSocket support, and Node >= 22.')}connect(e){return new Promise((n,s)=>{this.ws=new WebSocket(e),this.ws.binaryType="blob",this.ws.addEventListener("open",()=>n(),{once:!0}),this.ws.addEventListener("error",()=>s(new l(u.FETCH_ERROR,"Error event raised on WebSocket")),{once:!0}),this.ws.addEventListener("close",i=>{i.reason&&b.warn(`WebSocket connection closed by server. Reason: '${i.reason}'`)})})}send(e){if(!this.ws||this.ws.readyState!==WebSocket.OPEN)throw new l(u.REQUEST_ERROR,"WebSocket is not open.");this.ws.send(e)}async*listen(){if(!this.ws)throw new l(u.REQUEST_ERROR,"WebSocket is not connected.");let e=[],n=[],s=null,i=!1,o=async c=>{let d;if(c.data instanceof Blob)d=await c.data.text();else if(typeof c.data=="string")d=c.data;else{n.push(new l(u.PARSE_FAILED,`Failed to parse WebSocket response. Expected data to be a Blob or string, but was ${typeof c.data}.`)),s&&(s(),s=null);return}try{let _=JSON.parse(d);e.push(_)}catch(_){let g=_;n.push(new l(u.PARSE_FAILED,`Error parsing WebSocket message to JSON: ${g.message}`))}s&&(s(),s=null)},r=()=>{n.push(new l(u.FETCH_ERROR,"WebSocket connection error.")),s&&(s(),s=null)},a=c=>{c.reason&&b.warn(`WebSocket connection closed by the server with reason: ${c.reason}`),i=!0,s&&(s(),s=null),this.ws?.removeEventListener("message",o),this.ws?.removeEventListener("close",a),this.ws?.removeEventListener("error",r)};for(this.ws.addEventListener("message",o),this.ws.addEventListener("close",a),this.ws.addEventListener("error",r);!i;){if(n.length>0)throw n.shift();e.length>0?yield e.shift():await new Promise(c=>{s=c})}if(n.length>0)throw n.shift()}close(e,n){return new Promise(s=>{if(!this.ws||(this.ws.addEventListener("close",()=>s(),{once:!0}),this.ws.readyState===WebSocket.CLOSED||this.ws.readyState===WebSocket.CONNECTING))return s();this.ws.readyState!==WebSocket.CLOSING&&this.ws.close(e,n)})}};var We=class{constructor(e,n,s,i){this._setupMessage=e,this._apiSettings=n,this._sessionResumption=s,this.isClosed=!1,this.inConversation=!1,this._serverMessages=null,this._webSocketHandler=i||new je,this.connectionPromise=this._connectSession(this._sessionResumption)}async _connectSession(e){let n=new Ve(this._apiSettings);await this._webSocketHandler.connect(n.toString());try{this._serverMessages=this._webSocketHandler.listen();let s={...this._setupMessage,setup:{...this._setupMessage.setup}};e&&(s.setup.sessionResumption=e),s.setup.systemInstruction&&(s.setup.systemInstruction=fi(s.setup.systemInstruction)),this._webSocketHandler.send(JSON.stringify(s));let i=(await this._serverMessages.next()).value;if(!i||typeof i!="object"||!("setupComplete"in i))throw await this._webSocketHandler.close(1011,"Handshake failure"),new l(u.RESPONSE_ERROR,"Server connection handshake failed. The server did not respond with a setupComplete message.");this.isClosed=!1}catch(s){throw await this._webSocketHandler.close(),s}}async resumeSession(e){if(!this._sessionResumption)throw new l(u.UNSUPPORTED,"Cannot resume session: no sessionResumption config provided");await this.close(),await this._connectSession(e)}async send(e,n=!0){if(this.isClosed)throw new l(u.REQUEST_ERROR,"This LiveSession has been closed and cannot be used.");let s=ui(e),i={clientContent:{turns:[zt(s)],turnComplete:n}};this._webSocketHandler.send(JSON.stringify(i))}async sendTextRealtime(e){if(this.isClosed)throw new l(u.REQUEST_ERROR,"This LiveSession has been closed and cannot be used.");let n={realtimeInput:{text:e}};this._webSocketHandler.send(JSON.stringify(n))}async sendAudioRealtime(e){if(this.isClosed)throw new l(u.REQUEST_ERROR,"This LiveSession has been closed and cannot be used.");let n={realtimeInput:{audio:e}};this._webSocketHandler.send(JSON.stringify(n))}async sendVideoRealtime(e){if(this.isClosed)throw new l(u.REQUEST_ERROR,"This LiveSession has been closed and cannot be used.");let n={realtimeInput:{video:e}};this._webSocketHandler.send(JSON.stringify(n))}async sendFunctionResponses(e){if(this.isClosed)throw new l(u.REQUEST_ERROR,"This LiveSession has been closed and cannot be used.");let n={toolResponse:{functionResponses:e.map(Wt)}};this._webSocketHandler.send(JSON.stringify(n))}async*receive(){if(this.isClosed)throw new l(u.SESSION_CLOSED,"Cannot read from a Live session that is closed. Try starting a new Live session.");if(this._serverMessages)for await(let e of this._serverMessages)if(e&&typeof e=="object")if(M.SERVER_CONTENT in e){let n=e.serverContent;n?.modelTurn?.parts&&(n.modelTurn.parts=n.modelTurn.parts.map(le)),yield{type:"serverContent",...n}}else if(M.TOOL_CALL in e)yield{type:"toolCall",...e.toolCall};else if(M.TOOL_CALL_CANCELLATION in e)yield{type:"toolCallCancellation",...e.toolCallCancellation};else if("goAway"in e){let n=e.goAway;yield{type:M.GOING_AWAY_NOTICE,timeLeft:hi(n.timeLeft)}}else M.SESSION_RESUMPTION_UPDATE in e?yield{type:M.SESSION_RESUMPTION_UPDATE,...e.sessionResumptionUpdate}:b.warn(`Received an unknown message type from the server: ${JSON.stringify(e)}`);else b.warn(`Received an invalid message from the server: ${JSON.stringify(e)}`)}async close(){this.isClosed||(this.isClosed=!0,await this._webSocketHandler.close(1e3,"Client closed session."))}};function hi(t){return!t||!t.endsWith("s")?0:Number(t.slice(0,-1))}var ze=class extends Ge{constructor(e,n,s){super(e,n.model),this._webSocketHandler=s,this.generationConfig=n.generationConfig||{},this.tools=n.tools,this.toolConfig=n.toolConfig,this.systemInstruction=li(n.systemInstruction)}async connect(e){let n;this._apiSettings.backend instanceof U?n=`projects/${this._apiSettings.project}/locations/${this._apiSettings.backend.location}/${this.model}`:n=`projects/${this._apiSettings.project}/${this.model}`;let{inputAudioTranscription:s,outputAudioTranscription:i,...o}=this.generationConfig,r=o.contextWindowCompression;delete o.contextWindowCompression;let a={setup:{model:n,generationConfig:o,contextWindowCompression:r,tools:this.tools,toolConfig:this.toolConfig,systemInstruction:this.systemInstruction,inputAudioTranscription:s,outputAudioTranscription:i,sessionResumption:e}},c=new We(a,this._apiSettings,e,this._webSocketHandler);return await c.connectionPromise,c}};var pi=16e3,mi=24e3,Kt="audio-processor",gi=`
  class AudioProcessor extends AudioWorkletProcessor {
    constructor(options) {
      super();
      this.targetSampleRate = options.processorOptions.targetSampleRate;
      // 'sampleRate' is a global variable available inside the AudioWorkletGlobalScope,
      // representing the native sample rate of the AudioContext.
      this.inputSampleRate = sampleRate;
    }

    /**
     * This method is called by the browser's audio engine for each block of audio data.
     * Input is a single input, with a single channel (input[0][0]).
     */
    process(inputs) {
      const input = inputs[0];
      if (input && input.length > 0 && input[0].length > 0) {
        const pcmData = input[0]; // Float32Array of raw audio samples.

        // Simple linear interpolation for resampling.
        const resampled = new Float32Array(Math.round(pcmData.length * this.targetSampleRate / this.inputSampleRate));
        const ratio = pcmData.length / resampled.length;
        for (let i = 0; i < resampled.length; i++) {
          resampled[i] = pcmData[Math.floor(i * ratio)];
        }

        // Convert Float32 (-1, 1) samples to Int16 (-32768, 32767)
        const resampledInt16 = new Int16Array(resampled.length);
        for (let i = 0; i < resampled.length; i++) {
          const sample = Math.max(-1, Math.min(1, resampled[i]));
          if (sample < 0) {
            resampledInt16[i] = sample * 32768;
          } else {
            resampledInt16[i] = sample * 32767;
          }
        }

        this.port.postMessage(resampledInt16);
      }
      // Return true to keep the processor alive and processing the next audio block.
      return true;
    }
  }

  // Register the processor with a name that can be used to instantiate it from the main thread.
  registerProcessor('${Kt}', AudioProcessor);
`,Ke=class{constructor(e,n,s){this.liveSession=e,this.options=n,this.deps=s,this.isStopped=!1,this.stopDeferred=new w,this.playbackQueue=[],this.scheduledSources=[],this.nextStartTime=0,this.isPlaybackLoopRunning=!1,this.liveSession.inConversation=!0,this.receiveLoopPromise=this.runReceiveLoop().finally(()=>this.cleanup()),this.deps.workletNode.port.onmessage=i=>{if(this.isStopped)return;let o=i.data,a={mimeType:"audio/pcm",data:btoa(String.fromCharCode.apply(null,Array.from(new Uint8Array(o.buffer))))};this.liveSession.sendAudioRealtime(a)}}async stop(){this.isStopped||(this.isStopped=!0,this.stopDeferred.resolve(),await this.receiveLoopPromise)}cleanup(){this.interruptPlayback(),this.deps.workletNode.port.onmessage=null,this.deps.workletNode.disconnect(),this.deps.sourceNode.disconnect(),this.deps.mediaStream.getTracks().forEach(e=>e.stop()),this.deps.audioContext.state!=="closed"&&this.deps.audioContext.close(),this.liveSession.inConversation=!1}enqueueAndPlay(e){this.playbackQueue.push(e),this.processPlaybackQueue()}interruptPlayback(){[...this.scheduledSources].forEach(e=>e.stop(0)),this.playbackQueue.length=0,this.nextStartTime=this.deps.audioContext.currentTime}async processPlaybackQueue(){if(!this.isPlaybackLoopRunning){for(this.isPlaybackLoopRunning=!0;this.playbackQueue.length>0&&!this.isStopped;){let e=this.playbackQueue.shift();try{let n=new Int16Array(e),s=n.length,i=this.deps.audioContext.createBuffer(1,s,mi),o=i.getChannelData(0);for(let a=0;a<s;a++)o[a]=n[a]/32768;let r=this.deps.audioContext.createBufferSource();r.buffer=i,r.connect(this.deps.audioContext.destination),this.scheduledSources.push(r),r.onended=()=>{this.scheduledSources=this.scheduledSources.filter(a=>a!==r)},this.nextStartTime=Math.max(this.deps.audioContext.currentTime,this.nextStartTime),r.start(this.nextStartTime),this.nextStartTime+=i.duration}catch(n){b.error("Error playing audio:",n)}}this.isPlaybackLoopRunning=!1}}async runReceiveLoop(){let e=this.liveSession.receive();for(;!this.isStopped;){let n=await Promise.race([e.next(),this.stopDeferred.promise]);if(this.isStopped||!n||n.done)break;let s=n.value;if(s.type==="serverContent"){let i=s;i.interrupted&&this.interruptPlayback();let o=i.modelTurn?.parts.find(r=>r?.type==="inlineData"&&r.inlineData?.mimeType?.startsWith("audio/"));if(o&&o.type==="inlineData"){let r=Uint8Array.from(atob(o.inlineData.data),a=>a.charCodeAt(0)).buffer;this.enqueueAndPlay(r)}}else if(s.type==="toolCall")if(!this.options.functionCallingHandler)b.warn("Received tool call message, but StartAudioConversationOptions.functionCallingHandler is undefined. Ignoring tool call.");else try{let i=await this.options.functionCallingHandler(s.functionCalls);this.isStopped||this.liveSession.sendFunctionResponses([i])}catch(i){throw new l(u.ERROR,`Function calling handler failed: ${i.message}`)}}}};async function qt(t,e={}){if(t.isClosed)throw new l(u.SESSION_CLOSED,"Cannot start audio conversation on a closed LiveSession.");if(t.inConversation)throw new l(u.REQUEST_ERROR,"An audio conversation is already in progress for this session.");if(typeof AudioWorkletNode>"u"||typeof AudioContext>"u"||typeof navigator>"u"||!navigator.mediaDevices)throw new l(u.UNSUPPORTED,"Audio conversation is not supported in this environment. It requires the Web Audio API and AudioWorklet support.");let n;try{n=new AudioContext,n.state==="suspended"&&await n.resume();let s=await navigator.mediaDevices.getUserMedia({audio:!0}),i=new Blob([gi],{type:"application/javascript"}),o=URL.createObjectURL(i);await n.audioWorklet.addModule(o);let r=n.createMediaStreamSource(s),a=new AudioWorkletNode(n,Kt,{processorOptions:{targetSampleRate:pi}});r.connect(a);let c=new Ke(t,e,{audioContext:n,mediaStream:s,sourceNode:r,workletNode:a});return{stop:()=>c.stop()}}catch(s){throw n&&n.state!=="closed"&&n.close(),s instanceof l||s instanceof DOMException?s:new l(u.ERROR,`Failed to initialize audio recording: ${s.message}`)}}function Yt(t=ee(),e){t=J(t);let n=H(t,x),s=e?.backend??new L,i=ii(s),o=n.getImmediate({identifier:i}),r=o.options;if(r){let a=e?.useLimitedUseAppCheckTokens,c=!!r.useLimitedUseAppCheckTokens;if(a!=null&&!!a!==c)throw new l(u.ALREADY_INITIALIZED,`getAI() has already been called for app "${t.name}" and this backend with useLimitedUseAppCheckTokens: ${c}. This option cannot be changed after the AI instance has been initialized. Pass the desired options to the first getAI() call for this app and backend, or omit useLimitedUseAppCheckTokens to reuse the existing instance.`);return o}return o.options={useLimitedUseAppCheckTokens:e?.useLimitedUseAppCheckTokens??!1},o}function Jt(t,e){if(!e.model)throw new l(u.NO_MODEL,"Must provide a model name for getLiveGenerativeModel. Example: getLiveGenerativeModel(ai, { model: 'my-model-name' })");return new ze(t,e)}function Ei(){I(new y(x,ai,"PUBLIC").setMultipleInstances(!0)),O($t,Ht),O($t,Ht,"esm2020")}Ei();var ue=class{constructor({connect:e,startAudio:n,onChange:s}){Object.assign(this,{connectModel:e,startAudio:n,onChange:s}),this.state="idle",this.version=0}update(e,n){this.state=e,this.onChange(e,n)}async release(e,n){try{await n?.stop()}finally{await e?.close()}}async fail(e,n){n===this.version&&(await this.stop(),this.update("error",e))}async connect(){if(!["idle","error"].includes(this.state))return;let e=++this.version;this.update("connecting");try{let n=await this.connectModel();if(e!==this.version){await n.close();return}this.session=n,this.update("ready")}catch(n){await this.fail(n,e)}}async start(){if(this.state!=="ready")return;let e=this.version,n=this.session;this.update("starting");try{let s=await this.startAudio(n);if(e!==this.version){await this.release(n,s);return}this.controller=s,this.update("active"),await n.send("Saluda brevemente en espa\xF1ol: pres\xE9ntate como Roni, asistente de IROS Business, y pregunta en qu\xE9 puedes ayudar. Aclara que por ahora solo conversamos y no cambias productos.",!0)}catch(s){await this.fail(s,e)}}async send(e){if(this.state!=="active")return!1;let n=this.version;try{return await this.session.send(e,!0),!0}catch(s){return await this.fail(s,n),!1}}async stop(){++this.version;let{session:e,controller:n}=this;this.session=this.controller=null,this.update("stopping");try{await this.release(e,n)}catch{}this.update("idle")}};var V=document.querySelector("#roni-voice-toggle"),sn=document.querySelector("#roni-voice-cancel"),Xt=document.querySelector("#roni-voice-status"),Qt=document.querySelector("#command-feedback"),bi=document.querySelector("#roni-command-form"),Je=document.querySelector("#roni-command"),Xe,de,Zt,Qe,en,tn;function j(t){Qt.textContent=t,Qt.hidden=!1}function nn(t){return t?.name==="NotAllowedError"?"Permite el acceso al micr\xF3fono en tu navegador y vuelve a conectar a Roni.":t?.name==="NotFoundError"?"Conecta un micr\xF3fono y vuelve a intentarlo.":t?.name==="NotReadableError"?"No se puede usar el micr\xF3fono. Revisa si otra aplicaci\xF3n lo est\xE1 ocupando.":t?.code?.startsWith("appCheck/")?"No se pudo validar App Check. En localhost, registra el token de depuraci\xF3n de la consola del navegador en Firebase y vuelve a intentarlo.":t?.code==="ai/api-not-enabled"?"Habilita Firebase AI Logic con Gemini Developer API en la consola de Firebase.":t?.userMessage?t.userMessage:"No se pudo mantener la conexi\xF3n con Roni. Revisa Firebase AI Logic, App Check y la conexi\xF3n a internet; vuelve a conectar."}var _i={idle:["Desconectada","Conectar a Roni"],connecting:["Conectando\u2026","Conectando\u2026"],ready:["Lista para hablar","Iniciar voz"],starting:["Abriendo micr\xF3fono\u2026","Abriendo micr\xF3fono\u2026"],active:["Voz conectada","Terminar voz"],stopping:["Cerrando\u2026","Cerrando\u2026"],error:["Sin conexi\xF3n","Reconectar a Roni"]},h=new ue({async connect(){if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.AudioWorkletNode)throw{userMessage:"Abre Business en Chrome con HTTPS o localhost para utilizar la voz y el micr\xF3fono."};if(!Xe){if(!Qe){let e=await fetch("/business/voice-config",{cache:"no-store"});if(!e.ok)throw new Error("Voice configuration unavailable");Qe=await e.json()}let t=Qe;if(t.missing.length)throw{userMessage:`Falta configurar ${t.missing.join(", ")} en el servidor para conectar a Roni.`};de||(de=ve(t.firebase,"iros-business-voice"),t.appCheckDebug&&["localhost","127.0.0.1"].includes(location.hostname)&&(self.FIREBASE_APPCHECK_DEBUG_TOKEN=!0),Zt=Ft(de,{provider:new ie(t.appCheckSiteKey||"localhost-debug"),isTokenAutoRefreshEnabled:!0})),await Bt(Zt),Xe=Jt(Yt(de,{backend:new L}),{model:t.model,systemInstruction:"Eres Roni, asistente de voz de IROS Business para vendedores. Habla en espa\xF1ol de M\xE9xico, con tono c\xE1lido y respuestas breves. Esta es la primera prueba de conversaci\xF3n. No tienes herramientas, acceso al inventario ni permisos para crear, consultar, editar o eliminar productos. No afirmes haber realizado operaciones ni inventes datos de la tienda. Si piden gestionar productos, explica que esa funci\xF3n llegar\xE1 despu\xE9s. Puedes conversar y explicar c\xF3mo ayudar\xE1s a gestionar una tienda.",generationConfig:{responseModalities:[Vt.AUDIO],speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:"Kore"}}}}})}return Xe.connect()},startAudio:qt,onChange(t,e){clearTimeout(en),clearTimeout(tn);let[n,s]=_i[t];if(V.textContent=s,V.disabled=["connecting","starting","stopping"].includes(t),V.setAttribute("aria-pressed",String(t==="active")),sn.hidden=!["connecting","ready","starting"].includes(t),Xt.textContent=t==="error"?nn(e):n,document.querySelector("#roni-sidebar-status").textContent=n,document.querySelector("#roni-mic-status").textContent=t==="active"?"Micr\xF3fono activo \xB7 Respuestas por voz":"El micr\xF3fono est\xE1 apagado.",t==="ready"&&(Xt.textContent="Pulsa Iniciar voz y permite el micr\xF3fono para escuchar el saludo de Roni.",tn=setTimeout(()=>void h.stop(),6e4)),t==="connecting"){let i=h.version;en=setTimeout(()=>void h.fail({userMessage:"La conexi\xF3n tard\xF3 demasiado. Comprueba App Check y vuelve a intentarlo."},i),3e4)}t==="active"&&j("Roni est\xE1 conectada. Puedes hablarle o enviarle un mensaje; responder\xE1 con voz. Por ahora no modifica productos."),t==="idle"&&j("Conversaci\xF3n terminada. Micr\xF3fono apagado."),t==="error"&&j(nn(e))}});V.addEventListener("click",()=>{h.state==="ready"?h.start():h.state==="active"?h.stop():h.connect()});sn.addEventListener("click",()=>void h.stop());bi.addEventListener("submit",async t=>{t.preventDefault();let e=Je.value.trim();if(e){if(h.state!=="active"){j("Conecta a Roni e inicia la voz para enviar tu mensaje y escuchar su respuesta."),V.focus();return}await h.send(e)&&(Je.value.trim()===e&&(Je.value=""),j("Mensaje enviado. Escucha la respuesta de Roni."))}});setInterval(()=>{h.state==="active"&&(h.session?.isClosed||!h.session?.inConversation)?h.fail({userMessage:"La sesi\xF3n de voz termin\xF3. Puedes volver a conectar a Roni."},h.version):h.state==="ready"&&h.session?.isClosed&&h.stop()},1e3);window.addEventListener("pagehide",()=>void h.stop());document.addEventListener("visibilitychange",()=>{document.hidden&&!["idle","error"].includes(h.state)&&h.stop()});
/*! Bundled license information:

@firebase/util/dist/postinstall.mjs:
@firebase/util/dist/index.esm.js:
@firebase/ai/dist/esm/index.esm.js:
@firebase/ai/dist/esm/index.esm.js:
@firebase/ai/dist/esm/index.esm.js:
@firebase/ai/dist/esm/index.esm.js:
  (**
   * @license
   * Copyright 2025 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/util/dist/index.esm.js:
@firebase/util/dist/index.esm.js:
@firebase/util/dist/index.esm.js:
@firebase/util/dist/index.esm.js:
@firebase/util/dist/index.esm.js:
@firebase/util/dist/index.esm.js:
@firebase/util/dist/index.esm.js:
@firebase/util/dist/index.esm.js:
@firebase/util/dist/index.esm.js:
@firebase/util/dist/index.esm.js:
@firebase/logger/dist/esm/index.esm.js:
  (**
   * @license
   * Copyright 2017 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/util/dist/index.esm.js:
  (**
   * @license
   * Copyright 2017 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)
  (**
   * @license
   * Copyright 2022 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/util/dist/index.esm.js:
  (**
   * @license
   * Copyright 2017 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)
  (**
   * @license
   * Copyright 2021 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/util/dist/index.esm.js:
  (**
   * @license
   * Copyright 2022 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/util/dist/index.esm.js:
  (**
   * @license
   * Copyright 2019 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)
  (**
   * @license
   * Copyright 2020 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/util/dist/index.esm.js:
  (**
   * @license
   * Copyright 2021 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)
  (**
   * @license
   * Copyright 2025 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/component/dist/esm/index.esm.js:
@firebase/app/dist/esm/index.esm.js:
@firebase/app/dist/esm/index.esm.js:
@firebase/app/dist/esm/index.esm.js:
  (**
   * @license
   * Copyright 2019 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/app/dist/esm/index.esm.js:
  (**
   * @license
   * Copyright 2019 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)
  (**
   * @license
   * Copyright 2023 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/app/dist/esm/index.esm.js:
  (**
   * @license
   * Copyright 2021 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)
  (**
   * @license
   * Copyright 2019 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/app-check/dist/esm/index.esm.js:
@firebase/app-check/dist/esm/index.esm.js:
@firebase/app-check/dist/esm/index.esm.js:
@firebase/app-check/dist/esm/index.esm.js:
  (**
   * @license
   * Copyright 2020 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/app-check/dist/esm/index.esm.js:
@firebase/app-check/dist/esm/index.esm.js:
  (**
   * @license
   * Copyright 2021 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/ai/dist/esm/index.esm.js:
@firebase/ai/dist/esm/index.esm.js:
@firebase/ai/dist/esm/index.esm.js:
@firebase/ai/dist/esm/index.esm.js:
@firebase/ai/dist/esm/index.esm.js:
@firebase/ai/dist/esm/index.esm.js:
@firebase/ai/dist/esm/index.esm.js:
@firebase/ai/dist/esm/index.esm.js:
@firebase/ai/dist/esm/index.esm.js:
@firebase/ai/dist/esm/index.esm.js:
@firebase/ai/dist/esm/index.esm.js:
@firebase/ai/dist/esm/index.esm.js:
@firebase/ai/dist/esm/index.esm.js:
  (**
   * @license
   * Copyright 2024 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/ai/dist/esm/index.esm.js:
  (**
   * @license
   * Copyright 2024 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)
  (**
   * @license
   * Copyright 2025 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/ai/dist/esm/index.esm.js:
  (**
   * @license
   * Copyright 2026 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/ai/dist/esm/index.esm.js:
  (**
   * @license
   * Copyright 2025 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)
  (**
   * @license
   * Copyright 2026 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/ai/dist/esm/index.esm.js:
  (**
   * @license
   * Copyright 2025 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)
  (**
   * @license
   * Copyright 2024 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)
*/
