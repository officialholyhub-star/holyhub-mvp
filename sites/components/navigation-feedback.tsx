"use client";
import { useEffect, useState } from "react";

/** Preserve Sites document/auth navigation while acknowledging clicks immediately. */
export function NavigationFeedback(){
  const [loading,setLoading]=useState(false);
  useEffect(()=>{
    const reset=()=>setLoading(false);
    const click=(event:MouseEvent)=>{
      if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
      const link=event.target instanceof Element?event.target.closest("a"):null;
      if(!link||link.hasAttribute("download")||(link.target&&link.target!=="_self"))return;
      const url=new URL(link.href);
      if(url.origin!==location.origin||url.pathname.startsWith("/api/"))return;
      if(url.pathname===location.pathname&&url.search===location.search)return;
      setLoading(true);
    };
    const submit=(event:SubmitEvent)=>{const form=event.target;if(!event.defaultPrevented&&form instanceof HTMLFormElement&&form.method.toLowerCase()==="get")setLoading(true);};
    document.addEventListener("click",click);document.addEventListener("submit",submit);window.addEventListener("pageshow",reset);window.addEventListener("beforeunload",reset);
    return ()=>{document.removeEventListener("click",click);document.removeEventListener("submit",submit);window.removeEventListener("pageshow",reset);window.removeEventListener("beforeunload",reset);};
  },[]);
  return loading?<div className="navigation-progress" role="status">Loading page…</div>:null;
}
