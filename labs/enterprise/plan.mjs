import F from '../family/family.js'
import {check} from './core.mjs'
export const adults={Member:'g',Wanjiru:'w',Daniel:'d'}
export function plan(mode,sealed=false){
 check(['split','grace'].includes(mode))
 let state=F.start()
 const step=(type,args={})=>state=F.step(state,{type,rev:state.rev,...args})
 if(mode==='grace')step('mode',{mode:'nominate',id:'g'})
 const {proposed,held}=F.result(state)
 if(sealed){
 // Called only after the separate reviewer, supervisor and three consent signatures verify.
 // External checks are assumed true for this fixture only.
 for(const key of F.required(state))step('check',{key})
 for(const id of Object.values(adults))step('consent',{id})
 for(const staff of ['Irene','Kamau'])step('approve',{staff})
 step('seal')
 check(JSON.stringify(state.final.routes)===JSON.stringify(proposed))
 check(JSON.stringify(state.final.protected)===JSON.stringify(held))
 }
 check(held.length===1&&held[0].beneficiary==='n'&&held[0].cents===450000&&held[0].recipient===null)
 check(proposed.every(x=>Object.values(adults).includes(x.to)&&!x.for.includes('n')))
 check(proposed.reduce((sum,x)=>sum+x.cents,0)===1395000)
 return {mode,roster:state.people,routes:proposed,protected:held}
}
export function designation(s){
 return {scope:s.tenant+'/'+s.id,revision:s.revision,allocation:plan(s.mode),currency:'KES',cents:1845000,document:s.evidence.payload.sha256,terms:'family-demo-v1'}
}
