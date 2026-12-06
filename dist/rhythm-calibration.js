(() => {
  const beat=.6, warmup=4, sampleCount=8, minSamples=5;
  const median=values=>{
    const sorted=[...values].sort((a,b)=>a-b),middle=Math.floor(sorted.length/2);
    return sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2;
  };
  let current;

  function open({apply,keys=[],onMeasurementChange}){
    current?.close();
    const dialog=document.createElement('dialog');
    dialog.className='rhythm-calibration';
    dialog.setAttribute('aria-label','싱크 자동 보정');
    dialog.innerHTML=`
      <h2>싱크 자동 보정</h2>
      <p>소리가 날 때마다 버튼을 누르세요. 스페이스바나 연주 키로도 입력할 수 있습니다.</p>
      <p role="status" data-status>연습 ${warmup}번 뒤, 측정 ${sampleCount}번 중 ${minSamples}번 이상 입력해 주세요.</p>
      <button type="button" data-tap>측정 시작</button>
      <button type="button" data-apply hidden>보정값 적용</button>
      <div class="rhythm-calibration-actions">
        <button type="button" data-retry hidden>다시 측정</button>
        <button type="button" data-close>닫기</button>
      </div>`;
    document.body.append(dialog);
    current=dialog;
    const find=selector=>dialog.querySelector(selector);
    const status=find('[data-status]'),tap=find('[data-tap]'),retry=find('[data-retry]'),save=find('[data-apply]');
    const sources=new Set();
    const measurements=new Map();
    const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
    let timer,practiceFrame,feedback,context,start,result,busy=false,measuring=false,run=0;
    let pointerTap=false,savePointer=false;

    function setMeasuring(active){
      if(measuring===active)return;
      measuring=active;
      onMeasurementChange?.(active);
    }

    function stop(){
      run++;
      busy=false;
      clearTimeout(timer);
      cancelAnimationFrame(practiceFrame);
      feedback?.cancel();
      for(const source of sources){try{source.stop();}catch{}}
      sources.clear();
      setMeasuring(false);
      tap.disabled=false;
      tap.textContent='다시 측정';
      delete dialog.dataset.stage;
    }
    function finish(){
      const values=[...measurements.values()];
      stop();
      if(values.length<minSamples){
        status.textContent=`입력이 ${values.length}번 잡혔습니다. 소리에 맞춰 ${minSamples}번 이상 눌러 주세요.`;
        return;
      }
      const center=median(values);
      const steady=values.filter(value=>Math.abs(value-center)<=65);
      if(steady.length<minSamples){
        status.textContent=`타이밍이 고른 입력이 ${steady.length}번입니다. 비슷한 타이밍으로 ${minSamples}번 이상 눌러 주세요.`;
        return;
      }
      result=Math.round(median(steady));
      status.textContent='추천 보정값 '+(result>0?'+':'')+result+' ms';
      tap.hidden=true;
      retry.hidden=false;
      save.hidden=false;
      save.focus();
    }
    function hit(event){
      if(!busy)return;
      const eventDelay=Math.max(0,Math.min(.1,(performance.now()-event.timeStamp)/1000));
      const elapsed=context.currentTime-start-eventDelay,index=Math.round(elapsed/beat);
      const delta=(elapsed-index*beat)*1000;
      if(index<0||index>=warmup+sampleCount||Math.abs(delta)>245)return;
      if(!reducedMotion.matches){
        feedback?.cancel();
        feedback=tap.animate([{filter:'brightness(1.3)'},{filter:'brightness(1)'}],140);
      }
      if(index<warmup||measurements.has(index))return;
      measurements.set(index,delta);
      if(dialog.dataset.stage==='measurement')showMeasurementCount();
      if(measurements.size===sampleCount)finish();
    }
    function showMeasurementCount(){
      status.textContent='측정 '+measurements.size+' / '+sampleCount+'회';
    }
    function showPracticeProgress(){
      dialog.dataset.stage='practice';
      let played=0;
      status.textContent='연습 0 / '+warmup+'회';
      function frame(){
        const elapsed=context.currentTime-start;
        if(elapsed>=warmup*beat){
          dialog.dataset.stage='measurement';
          showMeasurementCount();
          return;
        }
        const count=Math.max(0,Math.floor(elapsed/beat)+1);
        if(count!==played){
          played=count;
          status.textContent='연습 '+played+' / '+warmup+'회';
        }
        practiceFrame=requestAnimationFrame(frame);
      }
      practiceFrame=requestAnimationFrame(frame);
    }
    async function begin(){
      stop();
      const attempt=run;
      measurements.clear();
      savePointer=false;
      save.hidden=true;
      retry.hidden=true;
      tap.hidden=false;
      tap.disabled=true;
      tap.textContent='소리 준비 중';
      status.textContent='소리를 준비하고 있습니다.';
      try{
        setMeasuring(true);
        context=ArenaAudio.getContext();
        if(context.state!=='running')await context.resume();
        if(attempt!==run||!dialog.open)return;
        if(context.state!=='running')throw Error('audio unavailable');
        const lead=.65;
        start=context.currentTime+lead;
        busy=true;
        for(let i=0;i<warmup+sampleCount;i++){
          const at=start+i*beat,source=context.createOscillator(),gain=context.createGain();
          source.type='triangle';
          source.frequency.value=i<warmup?560:880;
          gain.gain.setValueAtTime(.001,at);
          gain.gain.exponentialRampToValueAtTime(.42,at+.005);
          gain.gain.setValueAtTime(.42,at+.024);
          gain.gain.exponentialRampToValueAtTime(.001,at+.10);
          source.connect(gain).connect(context.destination);
          sources.add(source);
          source.onended=()=>{source.disconnect();gain.disconnect();sources.delete(source);};
          source.start(at);
          source.stop(at+.105);
        }
        timer=setTimeout(finish,(lead+(warmup+sampleCount-1)*beat+.3)*1000);
        showPracticeProgress();
        tap.textContent='박자 입력';
        tap.disabled=false;
        tap.focus();
      }catch{
        if(attempt!==run)return;
        stop();
        status.textContent='소리를 재생하지 못했습니다. 다시 시도해 주세요.';
      }
    }
    retry.onclick=begin;
    tap.onpointerdown=event=>{
      if(event.button!==0)return;
      pointerTap=busy;
      if(pointerTap)hit(event);
    };
    tap.onclick=event=>{
      if(event.detail!==0&&pointerTap)return;
      if(busy){if(event.detail===0)hit(event);}
      else if(!measuring)begin();
    };
    dialog.addEventListener('keydown',event=>{
      if(!busy||event.repeat||!['Space',...keys].includes(event.code))return;
      event.preventDefault();
      event.stopPropagation();
      hit(event);
    });
    // A final touch can generate a click over the result button when it replaces the tap area.
    save.onpointerdown=event=>{savePointer=event.button===0;};
    save.onclick=event=>{
      if(event.detail!==0&&!savePointer)return;
      savePointer=false;
      apply(result);
      dialog.close();
    };
    find('[data-close]').onclick=()=>dialog.close();
    dialog.addEventListener('close',()=>{
      stop();
      if(current===dialog)current=null;
      dialog.remove();
    });
    dialog.showModal();
  }
  globalThis.ArenaRhythmCalibration={open,close:()=>current?.close()};
})();
