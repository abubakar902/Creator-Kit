import {structuredCloneSafe} from "./document-model.js";

export class DocumentHistory {
  constructor(initialState,{limit=80,onChange=()=>{}}={}) {
    this.limit=Math.max(2,Number(limit)||80);
    this.onChange=onChange;
    this.entries=[structuredCloneSafe(initialState)];
    this.index=0;
  }
  get canUndo(){return this.index>0;}
  get canRedo(){return this.index<this.entries.length-1;}
  get current(){return structuredCloneSafe(this.entries[this.index]);}
  commit(nextState){
    this.entries=this.entries.slice(0,this.index+1);
    this.entries.push(structuredCloneSafe(nextState));
    if(this.entries.length>this.limit)this.entries.shift();
    this.index=this.entries.length-1;
    this.onChange(this.current);
    return this.current;
  }
  undo(){if(!this.canUndo)return this.current;this.index--;this.onChange(this.current);return this.current;}
  redo(){if(!this.canRedo)return this.current;this.index++;this.onChange(this.current);return this.current;}
  reset(state){this.entries=[structuredCloneSafe(state)];this.index=0;this.onChange(this.current);return this.current;}
}
