import React, { useEffect, useState } from 'react';
import { Plus, GripVertical, X } from 'lucide-react';
import { FighterCard, type FighterItem } from './FighterCard';

type Slots = [number|null,number|null,number|null];
const initial=(ids:number[]):Slots=>[ids[0]??null,ids[1]??null,ids[2]??null];
export function useSquadSlots(selected:number[],onChange:(ids:number[])=>void){
  const [slots,setSlots]=useState<Slots>(()=>initial(selected));
  const [active,setActive]=useState(0);
  useEffect(()=>{setSlots(current=>current.filter((x):x is number=>x!==null).join(',')===selected.join(',')?current:initial(selected));},[selected]);
  function update(next:Slots){setSlots(next);onChange(next.filter((x):x is number=>x!==null));}
  function put(id:number,index:number){
    if(index<0||index>2)return;const next=[...slots] as Slots;const old=next.indexOf(id);
    if(old===index)return;
    if(old>=0)next[old]=next[index];next[index]=id;update(next);
    const empty=next.findIndex(x=>x===null);setActive(empty>=0?empty:index);
  }
  function remove(index:number){const next=[...slots] as Slots;next[index]=null;update(next);setActive(index);}
  function choose(id:number){const old=slots.indexOf(id);if(old>=0){remove(old);return;}const empty=slots.findIndex(x=>x===null);put(id,slots[active]===null?active:empty>=0?empty:active);}
  return {slots,active,setActive,put,remove,choose};
}
type Draft=ReturnType<typeof useSquadSlots>;
interface PickerProps {fighters:FighterItem[]; eligible:(fighter:FighterItem)=>boolean; draft:Draft; disabled?:boolean;}
export function FighterShelf({fighters,eligible,draft,disabled=false,layout='row'}:PickerProps & {layout?:'row'|'grid'}){
  return <div className={layout==='grid'?'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3 max-h-[34rem] overflow-y-auto p-2 pb-4':'flex gap-3 overflow-x-auto p-2 pb-4'} aria-label="Available fighters">
    {fighters.map(f=>{const position=draft.slots.indexOf(f.id),allowed=eligible(f);return <button key={f.id} type="button" data-sound="select" disabled={disabled||!allowed} draggable={!disabled&&allowed} onDragStart={e=>{e.dataTransfer.setData('text/plain',String(f.id));e.dataTransfer.effectAllowed='move';}} onClick={()=>draft.choose(f.id)} aria-pressed={position>=0} aria-label={`${f.decrypted?.name||`Sealed fighter ${f.id}`}${allowed?position>=0?`, selected in slot ${position+1}, activate to remove`:`, drag or activate to select`:`, unavailable`}`} className={`squad-shelf-card relative ${layout==='grid'?'w-full':'w-36 sm:w-40 shrink-0'} text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300 disabled:opacity-45 disabled:cursor-not-allowed ${position>=0?'ring-2 ring-amber-300 rounded-2xl':''}`}>
      <span className="absolute z-20 top-2 right-2 rounded-md bg-black/85 px-1.5 py-1 text-[10px] font-black text-amber-200">{!allowed?'UNAVAILABLE':position>=0?`SLOT ${position+1}`:<GripVertical className="h-4 w-4"/>}</span><span className="pointer-events-none block"><FighterCard fighter={f} compact selectionMode /></span>
    </button>})}
    {!fighters.length&&<p className="text-xs text-stone-400">No fighters in your Barracks yet.</p>}
  </div>;
}
export function SquadSlots({fighters,eligible,draft,disabled=false,label='Your squad'}:PickerProps & {label?:string}){
  return <div className="grid grid-cols-3 gap-2" aria-label={label}>
    {draft.slots.map((id,index)=>{const fighter=fighters.find(f=>f.id===id);return <div key={index} className={`relative min-w-0 rounded-xl border-2 ${draft.active===index?'border-amber-300 shadow-[0_0_18px_rgba(245,158,11,.28)]':'border-stone-700'} bg-black/80`} onDragOver={e=>{if(!disabled){e.preventDefault();e.dataTransfer.dropEffect='move';}}} onDrop={e=>{e.preventDefault();const id=Number(e.dataTransfer.getData('text/plain'));const f=fighters.find(item=>item.id===id);if(!disabled&&f&&eligible(f))draft.put(id,index);}}>
      <button type="button" data-sound="select" disabled={disabled} onClick={()=>draft.setActive(index)} aria-label={`Slot ${index+1}: ${fighter?.decrypted?.name|| (fighter?`sealed fighter ${fighter.id}`:'empty')}. Select this slot, then choose a fighter.`} aria-pressed={draft.active===index} className="w-full text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-white rounded-lg">
        <span className="block px-2 py-1 text-[10px] font-black tracking-wider text-amber-300">LANE {index+1}</span>
        {fighter?<span className="pointer-events-none block"><FighterCard fighter={fighter} compact selectionMode /></span>:<span className="flex min-h-[155px] sm:min-h-[220px] flex-col items-center justify-center gap-2 border-t border-dashed border-stone-700 px-1 text-center text-xs text-stone-400"><Plus className="h-6 w-6 text-amber-500"/>Drop here<br/>or tap to select</span>}
      </button>
      {fighter&&!disabled&&<button type="button" data-sound="select" onClick={()=>draft.remove(index)} aria-label={`Remove fighter ${fighter.id} from slot ${index+1}`} className="absolute z-20 right-1 top-1 rounded-full bg-black/90 p-1 text-white border border-stone-600"><X className="w-3 h-3"/></button>}
    </div>})}
  </div>;
}
