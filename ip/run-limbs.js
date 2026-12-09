/* Detachable 335×407 SVG rig. All body color comes from the VI image. */
window.PortfolioRunLimbs = (() => {
  const svgNS = 'http://www.w3.org/2000/svg';
  const stance = .42;
  const legPieces = [
    {
      name:'far', offset:0, hip:[146,325], knee:[137,354], ankle:[130,379],
      sole:[103,162,401],
      outline:'M119 317Q143 313 169 326L192 338L190 349L172 363L169 379L177 406H89V376L103 358L105 338Z',
      trim:'M119 328Q145 325 171 334L192 341L190 349L172 363L169 379L177 406H89V376L103 358L105 340Z',
    },
    {
      name:'near', offset:.5, hip:[227,327], knee:[228,353], ankle:[231,379],
      sole:[200,268,401],
      outline:'M195 334Q211 322 231 319L268 321L280 340L275 360L265 376L279 406H190V379L193 364L187 347Z',
      trim:'M196 341Q214 332 234 329L268 330L280 342L275 360L265 376L279 406H190V379L193 364L187 347Z',
    },
  ];
  const armOutline='M151 243L155 258L145 282L128 305L106 321L69 329L56 316L59 292L79 284L99 260L119 249Z';
  const armTrim='M143 253L151 260L145 282L128 305L106 321L69 329L56 316L59 292L79 284L99 260L119 252Z';

  function node(name, parent, attrs={}) {
    const element = parent.ownerDocument.createElementNS(svgNS,name);
    for (const [key,value] of Object.entries(attrs)) element.setAttribute(key,value);
    parent.append(element);
    return element;
  }
  function clamp(value) { return Math.max(0,Math.min(1,value)); }
  function mix(a,b,weight) { return a+(b-a)*weight; }
  function radians(degrees) { return degrees*Math.PI/180; }
  function vecLength(v) { return Math.hypot(v[0],v[1]); }
  function delta(a,b) { return [b[0]-a[0],b[1]-a[1]]; }
  function pair(v) { return v.map(n=>n.toFixed(3)).join(' '); }

  function mount(svg,{id}) {
    const defs=svg.querySelector('defs');
    const torsoMask=svg.querySelector('mask[id="'+id('body')+'"]');
    const perform=svg.querySelector('[data-pose="perform"]');
    const rig=node('g',perform,{'data-pose':'run-limbs'});
    perform.insertBefore(rig,perform.firstChild);
    function pathClip(key,d) {
      node('path',node('clipPath',defs,{id:id(key),clipPathUnits:'userSpaceOnUse'}),{d});
    }
    function rectClip(key,y,height) {
      node('rect',node('clipPath',defs,{id:id(key),clipPathUnits:'userSpaceOnUse'}),{x:0,y,width:335,height});
    }
    function maskedArt(parent,shape,section) {
      const moving=node('g',parent);
      const crop=node('g',moving,{'clip-path':'url(#'+id(shape)+')'});
      const art=section?node('g',crop,{'clip-path':'url(#'+id(section)+')'}):crop;
      node('use',art,{href:'#'+id('art')});
      return moving;
    }
    rectClip('run-thigh',310,51);
    rectClip('run-shin',346,35);
    rectClip('run-shoe',374,33);
    pathClip('run-arm',armOutline);
    node('path',torsoMask,{d:armTrim,fill:'#000'});
    const hanging=maskedArt(rig,'run-arm');
    const legs=legPieces.map(leg=>{
      const key='run-leg-'+leg.name;
      pathClip(key,leg.outline);
      node('path',torsoMask,{d:leg.trim,fill:'#000'});
      const layer=node('g',rig,{'data-run-leg':leg.name});
      return {...leg,
        upper:maskedArt(layer,key,'run-thigh'),
        lower:maskedArt(layer,key,'run-shin'),
        foot:maskedArt(layer,key,'run-shoe'),
      };
    });

    function set({cycles=0,weight=1,stride=52,bob=0}={}) {
      const amount=clamp(weight);
      const pump=Math.cos(cycles*2*Math.PI);
      hanging.setAttribute('transform','rotate('+((22*pump-7)*amount).toFixed(2)+' 131 259)');
      for (const leg of legs) placeLeg(leg,cycles,amount,stride,bob);
      // This absolute angle blends naturally with the existing pointing arm.
      return {weight:amount,rightArmAngle:68-24*pump};
    }
    set({weight:0});
    return {set};
  }

  function stridePose(phase,stride) {
    const p=phase-Math.floor(phase);
    if (p<stance) {
      const t=p/stance;
      return {
        x:stride*(.5-t), lift:0,
        tilt:8*(1-clamp(t/.16))-20*clamp((t-.70)/.30),
        contact:t<.16?'heel':t>.7?'toe':null, pinWeight:1,
      };
    }
    const t=(p-stance)/(1-stance);
    const smooth=t*t*(3-2*t);
    return {
      x:stride*(-.5+smooth),
      lift:35*Math.pow(Math.sin(Math.PI*t),1.15),
      tilt:-20*(1-t)+8*t+29*Math.sin(2*Math.PI*t),
      contact:t<.15?'toe':t>.85?'heel':null,
      pinWeight:t<.15?1-clamp(t/.15):clamp((t-.85)/.15),
    };
  }

  function kneeFor(leg,target) {
    const offset=delta(leg.hip,target);
    const length=vecLength(offset);
    const upper=vecLength(delta(leg.hip,leg.knee));
    const lower=vecLength(delta(leg.knee,leg.ankle));
    const reach=Math.max(1,length/((upper+lower)*.985));
    const a=upper*reach,b=lower*reach;
    const along=(a*a-b*b+length*length)/(2*length);
    const bend=Math.sqrt(Math.max(0,a*a-along*along));
    const direction=offset.map(value=>value/length);
    return [
      leg.hip[0]+direction[0]*along+direction[1]*bend,
      leg.hip[1]+direction[1]*along-direction[0]*bend,
    ];
  }

  function aim(segment,from,to,start,end) {
    const before=delta(from,to), after=delta(start,end);
    const angle0=Math.atan2(before[1],before[0])*180/Math.PI;
    const angle1=Math.atan2(after[1],after[0])*180/Math.PI;
    const extension=vecLength(after)/vecLength(before);
    segment.setAttribute('transform',
      'translate('+pair(start)+') rotate('+angle1.toFixed(3)+') scale('+extension.toFixed(4)+' 1) rotate('+(-angle0).toFixed(3)+') translate('+pair(from.map(n=>-n))+')');
  }

  function placeLeg(leg,cycles,weight,stride,bob) {
    const pose=stridePose(cycles+leg.offset,stride);
    const ankle=[leg.ankle[0]+weight*pose.x,leg.ankle[1]-weight*(pose.lift+bob)];
    const angle=pose.tilt*weight;
    if (pose.contact && angle) {
      // The corner touching the floor stays fixed as the shoe rolls at landing
      // or toe-off. Match travel to the stance derivative for no ground skid.
      const [heel,toe,soleY]=leg.sole;
      const pin=pose.contact==='heel'?heel:toe;
      const [x,y]=delta(leg.ankle,[pin,soleY]);
      const theta=radians(angle);
      ankle[0]+=pose.pinWeight*(x-x*Math.cos(theta)+y*Math.sin(theta));
      ankle[1]+=pose.pinWeight*(y-x*Math.sin(theta)-y*Math.cos(theta));
    }
    const bent=kneeFor(leg,ankle);
    const knee=leg.knee.map((v,i)=>mix(v,bent[i],weight));
    aim(leg.upper,leg.hip,leg.knee,leg.hip,knee);
    aim(leg.lower,leg.knee,leg.ankle,knee,ankle);
    leg.foot.setAttribute('transform',
      'translate('+pair(ankle)+') rotate('+angle.toFixed(3)+') translate('+pair(leg.ankle.map(n=>-n))+')');
  }

  return {mount,stance};
})();
