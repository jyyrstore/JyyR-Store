(function(){
  const api=window.JYYRApi,toast=window.JYYRToast;
  const money=v=>window.JYYR.formatIDR(v), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));

  function filterOwnerIconGallery(form){
    const input=form.querySelector('#owner-icon-query');
    const items=[...document.querySelectorAll('[data-owner-icon-item]')];
    const status=form.querySelector('[data-owner-icon-search-status]');
    const empty=document.querySelector('[data-owner-icon-search-empty]');
    const query=String(input?.value||'').trim().toLocaleLowerCase();
    let visible=0;
    items.forEach(item=>{
      const name=String(item.dataset.iconName||'').toLocaleLowerCase();
      const matches=name.includes(query);
      item.hidden=!matches;
      if(matches)visible++;
    });
    if(status)status.textContent=`Menampilkan ${visible} dari ${items.length} icon.`;
    if(empty)empty.hidden=visible>0;
  }

  document.addEventListener('input',event=>{
    const form=event.target.closest('[data-owner-icon-search]');
    if(form)filterOwnerIconGallery(form);
  });
  document.addEventListener('reset',event=>{
    const form=event.target.closest('[data-owner-icon-search]');
    if(form)window.setTimeout(()=>filterOwnerIconGallery(form),0);
  });
  document.addEventListener('submit',event=>{
    if(event.target.matches('[data-owner-icon-search]'))event.preventDefault();
  });

  document.addEventListener('click',async event=>{
    const button=event.target.closest('[data-sprintpedia-order-action]');
    if(!button)return;
    const action=button.dataset.sprintpediaOrderAction;
    const actions=button.closest('[data-sprintpedia-order-actions]');
    const orderId=actions?.dataset.orderId;
    if(!orderId||!['refill','cancel'].includes(action))return;
    if(action==='cancel'&&!(await window.JYYRModal.confirm('Ajukan pembatalan pesanan ini ke provider?')))return;
    button.disabled=true;
    try{
      await api.request(`/api/sprintpedia/orders/${encodeURIComponent(orderId)}/action/${action}`,{method:'POST',body:{}});
      toast?.success(action==='cancel'?'Permintaan cancel berhasil dikirim ke provider.':'Permintaan refill berhasil dikirim ke provider.');
      button.remove();
      if(actions&&!actions.querySelector('[data-sprintpedia-order-action]'))actions.remove();
    }catch(error){
      toast?.error(error.message||'Permintaan aksi pesanan gagal.');
      button.disabled=false;
    }
  });

  function initializeSprintpediaOrderForm(){
    const form=document.querySelector('[data-sprintpedia-order-form]');
    if(!form)return;
    const groupSelect=form.querySelector('[data-sprintpedia-group]');
    const serviceSelect=form.querySelector('[data-sprintpedia-service]');
    const serviceSearch=form.querySelector('[data-sprintpedia-service-search]');
    const serviceSearchMenu=form.querySelector('[data-sprintpedia-service-search-menu]');
    const serviceSearchResults=form.querySelector('[data-sprintpedia-service-search-results]');
    const serviceSearchEmpty=form.querySelector('[data-sprintpedia-service-search-empty]');
    const optionsTemplate=form.querySelector('[data-sprintpedia-service-options]');
    const target=form.querySelector('[data-sprintpedia-target]');
    const quantity=form.querySelector('[data-sprintpedia-quantity]');
    const comments=form.querySelector('[data-sprintpedia-comments]');
    const commentsField=form.querySelector('[data-sprintpedia-comments-field]');
    const customLink=form.querySelector('[data-sprintpedia-custom-link]');
    const customLinkField=form.querySelector('[data-sprintpedia-custom-link-field]');
    const priceBadge=form.querySelector('[data-sprintpedia-price-badge]');
    const refillBadge=form.querySelector('[data-sprintpedia-refill-badge]');
    const cancelBadge=form.querySelector('[data-sprintpedia-cancel-badge]');
    const description=form.querySelector('[data-sprintpedia-description]');
    const descriptionExtra=form.querySelector('[data-sprintpedia-description-extra]');
    const descriptionOther=form.querySelector('[data-sprintpedia-description-other]');
    const notesSection=form.querySelector('[data-sprintpedia-notes]');
    const notesList=form.querySelector('[data-sprintpedia-notes-list]');
    const descriptionToggle=form.querySelector('[data-sprintpedia-description-toggle]');
    const avgTime=form.querySelector('[data-sprintpedia-avg-time]');
    const avgTimeValue=form.querySelector('[data-sprintpedia-avg-time-value]');
    const minBadge=form.querySelector('[data-sprintpedia-min-badge]');
    const maxBadge=form.querySelector('[data-sprintpedia-max-badge]');
    const minButton=form.querySelector('[data-sprintpedia-min-button]');
    const maxButton=form.querySelector('[data-sprintpedia-max-button]');
    const totalOutput=form.querySelector('[data-sprintpedia-customer-total]');
    const status=form.querySelector('[data-sprintpedia-order-status]');
    const checkout=form.querySelector('[data-sprintpedia-checkout]');
    const paymentStatus=form.querySelector('[data-sprintpedia-payment-status]');
    const walletPayment=form.querySelector('input[name="paymentMethod"][value="BALANCE"]');
    const qrisPayment=form.querySelector('input[name="paymentMethod"][value="GATEWAY"]');
    const walletOption=walletPayment?.closest('.sprintpedia-order-payment-option');
    const qrisOption=qrisPayment?.closest('.sprintpedia-order-payment-option');
    const walletDetail=form.querySelector('[data-sprintpedia-wallet-detail]');
    const qrisLabel=form.querySelector('[data-sprintpedia-qris-label]');
    const serviceOptions=Array.from(optionsTemplate?.content?.querySelectorAll('option')||[]);
    const page=form.closest('[data-sprintpedia-order-page]');
    const checkoutPrerequisites=page?.dataset.checkoutPrerequisites==='true';
    const loggedIn=page?.dataset.loggedIn==='true';
    const buatqrisReady=page?.dataset.buatqrisReady==='true';
    const buatqrisMinimum=Number(page?.dataset.buatqrisMinimumAmount);
    const buatqrisMaximum=Number(page?.dataset.buatqrisMaximumAmount);
    const walletReady=page?.dataset.walletReady==='true';
    const walletBalance=Number(page?.dataset.walletBalance);
    let quoteRequestId=0;
    let quoteTimer=null;
    let currentQuote=null;

    if(!groupSelect||!serviceSelect||!optionsTemplate||!target||!quantity||!checkout)return;

    function selectedService(){
      return Array.from(serviceSelect.parentElement?.querySelectorAll('[data-jyyr-select-option]')||[])
        .find(option=>option.dataset.value===serviceSelect.value)||null;
    }

    function closeServiceSearch(){
      if(serviceSearchMenu)serviceSearchMenu.hidden=true;
      if(serviceSearchResults)serviceSearchResults.hidden=true;
      if(serviceSearchEmpty)serviceSearchEmpty.hidden=true;
      serviceSearch?.setAttribute('aria-expanded','false');
    }

    function renderServiceSearchResults(){
      if(!serviceSearch||!serviceSearchMenu||!serviceSearchResults)return;
      const query=serviceSearch.value.trim().toLocaleLowerCase('id-ID');
      serviceSearchResults.replaceChildren();
      if(serviceSearchEmpty)serviceSearchEmpty.hidden=true;
      if(!query){
        closeServiceSearch();
        return;
      }

      const matches=serviceOptions.filter(option=>{
        const label=String(option.dataset.label||option.textContent||'');
        return `${option.value} ${label}`.toLocaleLowerCase('id-ID').includes(query);
      });
      serviceSearchMenu.hidden=false;
      serviceSearchResults.hidden=matches.length===0;
      serviceSearch.setAttribute('aria-expanded','true');
      if(serviceSearchEmpty)serviceSearchEmpty.hidden=matches.length>0;

      for(const service of matches){
        const result=document.createElement('button');
        result.type='button';
        result.className='sprintpedia-service-search-result';
        result.setAttribute('role','option');
        result.setAttribute('aria-selected','false');
        result.dataset.serviceId=service.dataset.value;
        result.dataset.group=service.dataset.group||'';
        result.innerHTML=`<span class="sprintpedia-service-search-result-name">${esc(service.dataset.label||service.textContent)}</span>`;
        result.addEventListener('click',()=>{
          if(groupSelect.value!==result.dataset.group){
            groupSelect.value=result.dataset.group;
            groupSelect.dispatchEvent(new Event('change',{bubbles:true}));
          }
          const selectedOption=Array.from(serviceSelect.parentElement?.querySelectorAll('[data-jyyr-select-option]')||[])
            .find(option=>option.dataset.value===result.dataset.serviceId);
          if(!selectedOption)return;
          serviceSelect.value=selectedOption.dataset.value;
          serviceSelect.parentElement?.querySelectorAll('[data-jyyr-select-option]')
            .forEach(option=>option.setAttribute('aria-selected',String(option===selectedOption)));
          const serviceLabel=serviceSelect.parentElement?.querySelector('[data-jyyr-select-label]');
          if(serviceLabel)serviceLabel.textContent=selectedOption.dataset.label||selectedOption.textContent;
          serviceSelect.dispatchEvent(new Event('change',{bubbles:true}));
          serviceSearch.value=`${selectedOption.dataset.label||selectedOption.textContent} · ID ${selectedOption.dataset.value}`;
          closeServiceSearch();
        });
        serviceSearchResults.appendChild(result);
      }
    }

    function updatePaymentAvailability(quote,serviceOrderable){
      const amount=Number(quote?.customerTotal);
      const hasQuote=Number.isSafeInteger(amount)&&amount>=0;
      const walletAvailable=Boolean(hasQuote&&loggedIn&&checkoutPrerequisites&&serviceOrderable&&
        walletReady&&Number.isSafeInteger(walletBalance)&&walletBalance>=amount);
      const qrisAvailable=Boolean(hasQuote&&loggedIn&&checkoutPrerequisites&&serviceOrderable&&
        buatqrisReady&&Number.isSafeInteger(buatqrisMinimum)&&Number.isSafeInteger(buatqrisMaximum)&&
        amount>=buatqrisMinimum&&amount<=buatqrisMaximum);

      if(walletPayment){
        walletPayment.disabled=!walletAvailable;
        walletOption?.classList.toggle('is-unavailable',!walletAvailable);
        if(hasQuote&&!walletAvailable&&walletPayment.checked)walletPayment.checked=false;
        if(walletDetail)walletDetail.textContent=!loggedIn
          ?'Masuk untuk melihat saldo'
          :!checkoutPrerequisites||!serviceOrderable||!walletReady
            ?'Saldo tidak tersedia'
            :`${walletAvailable?'Saldo Tersedia':'Saldo Tidak Cukup'} ${money(walletBalance)}`;
      }
      if(qrisPayment){
        qrisPayment.disabled=!qrisAvailable;
        qrisOption?.classList.toggle('is-unavailable',!qrisAvailable);
        if(hasQuote&&!qrisAvailable&&qrisPayment.checked)qrisPayment.checked=false;
        if(qrisLabel)qrisLabel.textContent=qrisAvailable
          ?'BuatQris'
          :hasQuote&&amount<buatqrisMinimum?'BuatQris (minimum Rp1.000)'
            :hasQuote&&amount>buatqrisMaximum?'BuatQris (maksimum Rp1.000.000)'
            :loggedIn?'BuatQris (belum tersedia)':'BuatQris (masuk diperlukan)';
      }

      if(paymentStatus){
        if(!loggedIn)paymentStatus.textContent='Masuk untuk memilih metode pembayaran.';
        else if(!selectedService())paymentStatus.textContent='Pilih layanan untuk melihat metode pembayaran.';
        else if(!checkoutPrerequisites||!serviceOrderable)paymentStatus.textContent='Checkout belum tersedia untuk layanan ini.';
        else if(!hasQuote)paymentStatus.textContent='Pilih layanan dan jumlah untuk memeriksa metode pembayaran.';
        else if(amount<buatqrisMinimum){
          paymentStatus.textContent='Minimum transaksi QRIS Rp1.000.';
        }else if(amount>buatqrisMaximum){
          paymentStatus.textContent='Maksimum transaksi QRIS Rp1.000.000. Pilih Wallet atau kurangi quantity layanan.';
        }else if(!walletAvailable&&qrisAvailable){
          paymentStatus.textContent='Saldo Balance Wallet JYYR Store tidak mencukupi. Pilih BuatQris.';
        }else if(walletAvailable&&!qrisAvailable){
          paymentStatus.textContent='Pilih Balance Wallet JYYR Store. BuatQris belum tersedia.';
        }else if(walletAvailable&&qrisAvailable){
          paymentStatus.textContent='';
        }else{
          paymentStatus.textContent='Metode pembayaran tidak tersedia untuk transaksi ini.';
        }
      }

      const selected=form.querySelector('input[name="paymentMethod"]:checked');
      const methodReady=Boolean(selected&&!selected.disabled);
      checkout.disabled=!(hasQuote&&checkoutPrerequisites&&loggedIn&&serviceOrderable&&methodReady);
      return methodReady;
    }

    function appendDescriptionText(container,text){
      if(!container||!text)return;
      const paragraph=document.createElement('p');
      paragraph.textContent=text;
      container.appendChild(paragraph);
    }

    function cleanProviderText(value,collapseWhitespace=false){
      let text=String(value??'')
        .replace(/<\s*\/\s*br\s*>/gi,'\n')
        .replace(/<\s*br\s*\/?>/gi,'\n')
        .replace(/<\s*\/?\s*(?:p|div|li|ul|ol|h[1-6])\b[^>]*>/gi,'\n')
        .replace(/<[^>]*>/g,'')
        .replace(/(^|\s)\/?(?:br|b|strong|em|p|div|li|ul|ol)\s*>/gi,'$1')
        .replace(/&nbsp;/gi,' ');
      if(collapseWhitespace)return text.replace(/\s+/g,' ').trim();
      return text.split(/\r\n|\n|\r/)
        .map(line=>line.replace(/[\t ]+/g,' ').trim())
        .join('\n')
        .replace(/\n{3,}/g,'\n\n')
        .trim();
    }

    function renderServiceDescription(service){
      if(!description)return;
      description.replaceChildren();
      if(descriptionOther)descriptionOther.replaceChildren();
      if(notesList)notesList.replaceChildren();
      if(notesSection)notesSection.hidden=true;
      if(descriptionExtra)descriptionExtra.hidden=true;
      if(descriptionToggle){
        descriptionToggle.hidden=true;
        descriptionToggle.textContent='Lihat Selengkapnya';
        descriptionToggle.setAttribute('aria-expanded','false');
      }
      if(!service)return;

      const sourceLines=cleanProviderText(service.dataset.description||'')
        .replace(/\s+(?=(?:target|start|speed|refill|quality|drop|catatan|notes?)\s*:)/gi,'\n')
        .split(/\r\n|\n|\r/);
      const noteStart=sourceLines.findIndex(line=>/^\s*(?:catatan|notes?)\s*:/i.test(line));
      const mainLines=noteStart<0?sourceLines:[...sourceLines.slice(0,noteStart)];
      const noteLines=noteStart<0?[]:[
        sourceLines[noteStart].replace(/^\s*(?:catatan|notes?)\s*:\s*/i,''),
        ...sourceLines.slice(noteStart+1)
      ].filter((line,index,all)=>line!==''||all.slice(index+1).some(next=>next.trim()));
      const fieldOrder=['target','start','speed','refill','quality','drop'];
      const fieldLines=fieldOrder.flatMap(key=>mainLines.filter(line=>new RegExp(`^\\s*${key}\\s*:`,'i').test(line)));
      const otherLines=mainLines.filter(line=>!fieldOrder.some(key=>new RegExp(`^\\s*${key}\\s*:`,'i').test(line)));
      const hasRefill=fieldLines.some(line=>/^\s*refill\s*:/i.test(line));
      if(!hasRefill&&['true','false'].includes(service.dataset.refill)){
        fieldLines.push(`Refill: ${service.dataset.refill==='true'?'Ya':'Tidak'}`);
      }

      let summaryLines=[...fieldLines];
      let additionalLines=otherLines;
      if(!fieldLines.length){
        const firstContent=mainLines.findIndex(line=>line.trim());
        const compactEnd=firstContent<0?mainLines.length:Math.min(mainLines.length,firstContent+4);
        summaryLines=mainLines.slice(0,compactEnd);
        additionalLines=mainLines.slice(compactEnd);
      }
      appendDescriptionText(description,summaryLines.join('\n').trim());
      appendDescriptionText(descriptionOther,additionalLines.join('\n').trim());

      const visibleNotes=noteLines.filter(line=>line.trim());
      if(notesList&&visibleNotes.length){
        for(const line of visibleNotes){
          const item=document.createElement('li');
          item.textContent=line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/,'');
          notesList.appendChild(item);
        }
        notesSection.hidden=false;
      }

      const avg=cleanProviderText(service.dataset.avgTime||'',true);
      const hasAverage=Boolean(avg&&!/^(?:-|n\/?a|not available)$/i.test(avg));
      if(avgTime){
        avgTime.hidden=!hasAverage;
        if(avgTimeValue)avgTimeValue.textContent=hasAverage?avg:'';
      }
      const hasAdditional=Boolean(additionalLines.some(line=>line.trim())||visibleNotes.length||hasAverage||descriptionExtra?.querySelector('.sprintpedia-order-statistics'));
      if(descriptionToggle)descriptionToggle.hidden=!hasAdditional;
    }

    function syncBadgesAndInputs(){
      const service=selectedService();
      if(!service){
        if(priceBadge)priceBadge.textContent='Harga belum tersedia';
        if(refillBadge)refillBadge.textContent='Tidak Refill';
        if(cancelBadge)cancelBadge.textContent='Tidak Cancel';
        renderServiceDescription(null);
        if(quantity){quantity.value='';quantity.min='1';quantity.max='1';}
        if(minButton)minButton.disabled=true;
        if(maxButton)maxButton.disabled=true;
        if(commentsField)commentsField.hidden=true;
        if(customLinkField)customLinkField.hidden=true;
        if(totalOutput)totalOutput.textContent='—';
        checkout.disabled=true;
        if(status){status.textContent='';status.classList.add('is-unavailable');}
        return;
      }

      const minimum=Number(service.dataset.min);
      const maximum=Number(service.dataset.max);
      const isComments=service.dataset.providerType==='custom_comments';
      if(priceBadge){
        const rate=service.dataset.price||'';
        priceBadge.textContent=service.dataset.priceUnit==='per_1000'&&/^\d+$/.test(rate)
          ?`${money(Number(rate))}/K`:'Harga belum tersedia';
      }
      const refill=service.dataset.refill==='true';
      const refillDays=service.dataset.refillDays;
      if(refillBadge){
        refillBadge.textContent=refill
          ?`Refill${refillDays?` · ${refillDays} hari`:''}`:'Tidak Refill';
        refillBadge.classList.toggle('badge-success',refill);
        refillBadge.classList.toggle('badge-failed',!refill);
      }
      const cancel=service.dataset.cancel==='true';
      if(cancelBadge){
        cancelBadge.textContent=cancel?'Cancel':'Tidak Cancel';
        cancelBadge.classList.toggle('badge-success',cancel);
        cancelBadge.classList.toggle('badge-failed',!cancel);
      }
      renderServiceDescription(service);
      if(quantity){
        quantity.min=String(minimum);
        quantity.max=String(maximum);
        quantity.value=Number.isSafeInteger(minimum)&&minimum>0?String(minimum):'';
      }
      if(minBadge)minBadge.textContent=Number.isSafeInteger(minimum)?minimum:'—';
      if(maxBadge)maxBadge.textContent=Number.isSafeInteger(maximum)?maximum:'—';
      if(minButton)minButton.disabled=!Number.isSafeInteger(minimum)||minimum<1;
      if(maxButton)maxButton.disabled=!Number.isSafeInteger(maximum)||maximum<1;
      if(commentsField)commentsField.hidden=!isComments;
      if(customLinkField)customLinkField.hidden=!isComments;
      if(comments){comments.required=isComments;comments.value='';}
      if(customLink)customLink.value='';
      if(target)target.value='';
      updateQuoteAndGate();
    }

    function updateQuoteAndGate(){
      const service=selectedService();
      const minimum=Number(service?.dataset.min);
      const maximum=Number(service?.dataset.max);
      const amount=Number(quantity.value);
      const serviceOrderable=service?.dataset.orderable==='true';
      const quantityValid=Boolean(service&&/^\d+$/.test(quantity.value)&&Number.isSafeInteger(amount)&&
        Number.isSafeInteger(minimum)&&Number.isSafeInteger(maximum)&&amount>=minimum&&amount<=maximum);
      quantity.setAttribute('aria-invalid',quantity.value&&!quantityValid?'true':'false');
      const requestId=++quoteRequestId;
      currentQuote=null;
      if(quoteTimer)clearTimeout(quoteTimer);
      if(totalOutput)totalOutput.textContent='—';
      const canCheckout=Boolean(checkoutPrerequisites&&serviceOrderable&&loggedIn&&quantityValid);
      checkout.disabled=true;
      updatePaymentAvailability(null,serviceOrderable);
      if(status){
        status.classList.toggle('is-unavailable',!canCheckout);
        if(!loggedIn)status.textContent='Masuk untuk melanjutkan checkout.';
        else if(service&&quantity.value&&!quantityValid)status.textContent=`Jumlah harus berupa bilangan bulat antara ${minimum} dan ${maximum}.`;
        else if(!checkoutPrerequisites)status.textContent='Pemesanan SSM Panel belum tersedia. Checkout tetap dikunci sampai integrasi lolos validasi.';
        else if(!serviceOrderable)status.textContent='Layanan ini belum dibuka untuk pemesanan.';
        else if(!quantity.value)status.textContent='Masukkan jumlah layanan untuk melihat estimasi harga.';
        else if(quantityValid)status.textContent='Menghitung estimasi harga dari server…';
      }
      if(!quantityValid||!service)return;
      quoteTimer=setTimeout(async()=>{
        try{
          const serviceId=service.dataset.value;
          const quote=await api.request(`/api/sprintpedia/quote?serviceId=${encodeURIComponent(serviceId)}&quantity=${amount}`);
          if(requestId!==quoteRequestId||selectedService()?.dataset.value!==serviceId||Number(quantity.value)!==amount)return;
          currentQuote={serviceId,quantity:amount,...quote};
          if(totalOutput)totalOutput.textContent=money(quote.customerTotal);
          updatePaymentAvailability(quote,serviceOrderable);
          if(status){
            status.classList.toggle('is-unavailable',checkout.disabled);
            status.textContent=checkout.disabled?'':'Total dihitung server dan akan divalidasi ulang saat checkout.';
          }
        }catch(error){
          if(requestId!==quoteRequestId)return;
          updatePaymentAvailability(null,serviceOrderable);
          if(status){status.classList.add('is-unavailable');status.textContent=error.message||'Harga estimasi tidak tersedia.';}
          checkout.disabled=true;
        }
      },300);
    }

    function populateServices(groupKey){
      const matching=serviceOptions.filter(option=>option.dataset.group===groupKey);
      const menu=serviceSelect.parentElement?.querySelector('[data-jyyr-select-menu]');
      const label=serviceSelect.parentElement?.querySelector('[data-jyyr-select-label]');
      if(menu)menu.replaceChildren();
      serviceSelect.value='';
      for(const source of matching){
        const option=document.createElement('button');
        option.type='button';
        option.className='jyyr-select-option';
        option.setAttribute('role','option');
        option.setAttribute('data-jyyr-select-option','');
        option.dataset.value=source.value;
        option.dataset.label=source.dataset.label||source.textContent.split(' · ID ')[0];
        const optionLabel=document.createElement('span');
        optionLabel.className='sprintpedia-service-option-label';
        optionLabel.textContent=option.dataset.label;
        option.appendChild(optionLabel);
        option.setAttribute('aria-selected','false');
        for(const [key,value] of Object.entries(source.dataset))option.dataset[key]=value;
        menu?.appendChild(option);
      }
      const first=menu?.querySelector('[data-jyyr-select-option]');
      serviceSelect.value=first?.dataset.value||'';
      if(first)first.setAttribute('aria-selected','true');
      if(label)label.textContent=first?.dataset.label||'Layanan Tidak Tersedia';
      syncBadgesAndInputs();
    }

    groupSelect.addEventListener('change',()=>populateServices(groupSelect.value));
    serviceSelect.addEventListener('change',syncBadgesAndInputs);
    walletPayment?.addEventListener('change',()=>updatePaymentAvailability(currentQuote,selectedService()?.dataset.orderable==='true'));
    qrisPayment?.addEventListener('change',()=>updatePaymentAvailability(currentQuote,selectedService()?.dataset.orderable==='true'));
    qrisOption?.addEventListener('click',event=>{
      const amount=Number(currentQuote?.customerTotal);
      if(qrisPayment?.disabled&&Number.isSafeInteger(amount)&&amount<buatqrisMinimum){
        event.preventDefault();
        toast?.error('• Pembayaran QRIS minimal Rp1.000');
      }else if(qrisPayment?.disabled&&Number.isSafeInteger(amount)&&amount>buatqrisMaximum){
        event.preventDefault();
        toast?.error('• Maksimum transaksi QRIS Rp1.000.000');
      }
    });
    quantity.addEventListener('input',()=>{
      quantity.setCustomValidity('');
      updateQuoteAndGate();
    });
    const applyQuantityBound=(bound)=>{
      const service=selectedService();
      const value=service?.dataset[bound];
      if(!/^\d+$/.test(value||''))return;
      quantity.value=value;
      quantity.setCustomValidity('');
      quantity.dispatchEvent(new Event('input',{bubbles:true}));
    };
    minButton?.addEventListener('click',()=>applyQuantityBound('min'));
    maxButton?.addEventListener('click',()=>applyQuantityBound('max'));
    target.addEventListener('input',()=>target.setCustomValidity(target.value.trim()?'':'Target wajib diisi.'));
    comments?.addEventListener('input',()=>comments.setCustomValidity(
      comments.required&&comments.value.split(/\r?\n/).every(line=>!line.trim())
        ?'Isi setidaknya satu komentar.' : ''
    ));
    form.addEventListener('reset',()=>{
      setTimeout(()=>{
        populateServices(groupSelect.value);
        if(serviceSearch)serviceSearch.value='';
        closeServiceSearch();
        target.value='';
        target.setCustomValidity('');
        if(comments){comments.value='';comments.setCustomValidity('');}
        if(customLink)customLink.value='';
      },0);
    });

    serviceSearch?.addEventListener('input',renderServiceSearchResults);
    serviceSearch?.addEventListener('keydown',event=>{
      if(event.key==='Escape')closeServiceSearch();
      if(event.key==='ArrowDown'){
        const firstResult=serviceSearchResults?.querySelector('.sprintpedia-service-search-result');
        if(firstResult){event.preventDefault();firstResult.focus();}
      }
    });
    descriptionToggle?.addEventListener('click',()=>{
      const expanded=descriptionToggle.getAttribute('aria-expanded')==='true';
      descriptionToggle.setAttribute('aria-expanded',String(!expanded));
      if(descriptionExtra)descriptionExtra.hidden=expanded;
      descriptionToggle.textContent=expanded?'Lihat Selengkapnya':'Ciutkan';
    });

    form.addEventListener('submit',async event=>{
      event.preventDefault();
      const service=selectedService();
      const amountText=quantity.value;
      const amount=Number(amountText);
      const min=Number(service?.dataset.min);
      const max=Number(service?.dataset.max);
      if(!target.value.trim())target.setCustomValidity('Target wajib diisi.');
      else target.setCustomValidity('');
      if(!/^\d+$/.test(amountText)||!Number.isSafeInteger(amount)||amount<min||amount>max){
        quantity.setCustomValidity(`Jumlah harus bilangan bulat antara ${min} dan ${max}.`);
      }else quantity.setCustomValidity('');
      if(comments?.required&&comments.value.split(/\r?\n/).every(line=>!line.trim())){
        comments.setCustomValidity('Isi setidaknya satu komentar.');
      }else comments?.setCustomValidity('');
      if(!form.reportValidity())return;
      if(!checkoutPrerequisites||service?.dataset.orderable!=='true'){
        toast?.error('Pemesanan layanan ini belum tersedia.');
        return;
      }

      const selectedPayment=form.querySelector('input[name="paymentMethod"]:checked');
      if(selectedPayment?.value==='GATEWAY'&&
        Number.isSafeInteger(Number(currentQuote?.customerTotal))&&
        (Number(currentQuote.customerTotal)<buatqrisMinimum||Number(currentQuote.customerTotal)>buatqrisMaximum)){
        toast?.error(Number(currentQuote.customerTotal)>buatqrisMaximum
          ?'• Maksimum transaksi QRIS Rp1.000.000'
          :'• Pembayaran QRIS minimal Rp1.000');
        return;
      }
      if(!selectedPayment||selectedPayment.disabled){
        toast?.error(paymentStatus?.textContent||'Pilih metode pembayaran yang tersedia.');
        return;
      }
      const paymentMethod=selectedPayment.value;
      const orderInput={
        serviceId:service.dataset.value,
        target:target.value.trim(),
        quantity:amount,
        ...(service.dataset.providerType==='custom_comments'?{
          customComments:comments.value,
          ...(customLink?.value.trim()?{customLink:customLink.value.trim()}: {})
        }:{}),
        paymentMethod,
        expectedPreTransactionTotal:currentQuote?.serviceId===service.dataset.value&&currentQuote.quantity===amount
          ?currentQuote.preTransactionTotal:null
      };
      if(!Number.isSafeInteger(orderInput.expectedPreTransactionTotal)){
        toast?.error('Estimasi harga belum tersedia. Tunggu hingga harga terbaru dimuat.');
        return;
      }
      const action=beginIdempotentAction('sprintpedia-order',JSON.stringify({
        platform:form.closest('[data-sprintpedia-order-page]')?.dataset.platformKey||location.pathname,
        ...orderInput
      }));
      const wasDisabled=checkout.disabled;
      checkout.disabled=true;
      try{
        const result=await api.request('/api/sprintpedia/orders',{
          method:'POST',
          body:{...orderInput,idempotencyKey:action.key,returnUrl:location.origin+'/orders'}
        });
        completeIdempotentAction(action);
        const payment=result.payment?.payment||result.payment;
        let destination;
        if(String(payment?.provider||'').toLowerCase()==='buatqris'&&payment?.id){
          destination='/payment/'+encodeURIComponent(payment.public_id||payment.id);
        }else if(result.payment?.paymentUrl){
          destination=result.payment.paymentUrl;
        }else if(result.order?.id){
          destination='/orders/'+encodeURIComponent(result.order.id)+'?review=1';
        }else{
          destination='/orders';
        }
        location.href=destination;
      }catch(error){
        toast?.error(error.code==='BUATQRIS_INVALID_AMOUNT'
          ?error.message||'• Maksimum transaksi QRIS Rp1.000.000'
          :error.message||'Checkout belum berhasil.');
      }finally{
        checkout.disabled=wasDisabled;
      }
    });

    populateServices(groupSelect.value);
  }

  initializeSprintpediaOrderForm();

  window.addEventListener('pageshow',event=>{
    if(!event.persisted)return;

    document
      .querySelectorAll('[data-buy-now]:disabled')
      .forEach(button=>{
        button.disabled=false;
      });
  });

  function beginIdempotentAction(scope,identity){
    const storageKey=
      'jyyr:idempotency:'+scope+':'+encodeURIComponent(String(identity));
    let key=null;

    try{
      key=sessionStorage.getItem(storageKey);
    }catch{ /* Storage may be unavailable; the key remains valid in-page. */ }

    if(!key){
      key=window.crypto?.randomUUID?.()||
        `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;

      try{
        sessionStorage.setItem(storageKey,key);
      }catch{ /* The request remains protected for in-page retries. */ }
    }

    return {key,storageKey};
  }

  function completeIdempotentAction(action){
    try{
      if(action?.storageKey)sessionStorage.removeItem(action.storageKey);
    }catch{ /* Keep request handling independent from storage availability. */ }
  }

  function enhancePasswordFields(){
    document
      .querySelectorAll(
        'input[type="password"]:not([data-password-visibility-ready])'
      )
      .forEach(input=>{
        input.dataset.passwordVisibilityReady='1';

        const wrapper=document.createElement('div');
        wrapper.className='password-field-wrap';

        input.parentNode?.insertBefore(wrapper,input);
        wrapper.appendChild(input);

        const button=document.createElement('button');
        button.type='button';
        button.className='icon-button password-visibility-toggle';
        button.setAttribute('aria-label','Lihat sandi');
        button.title='Lihat sandi';
        button.innerHTML=[
          window.JYYRIcon?.('eye')||'',
          window.JYYRIcon?.('eye-closed')||''
        ].join('');

        button.addEventListener('click',()=>{
          const visible=input.type==='password';

          input.type=visible?'text':'password';

          const label=visible?'Sembunyikan sandi':'Lihat sandi';

          button.classList.toggle('is-visible',visible);
          button.setAttribute('aria-label',label);
          button.title=label;
        });

        wrapper.appendChild(button);
      });
  }

  function appendProductDescriptionInline(parent,value){
    const source=String(value??'');
    const markers=[
      {token:'```',tag:'code',plain:true},
      {token:'**',tag:'strong'},
      {token:'__',tag:'strong'},
      {token:'~~',tag:'del'},
      {token:'*',tag:'strong'},
      {token:'_',tag:'em'},
      {token:'~',tag:'del'},
      {token:'`',tag:'code',plain:true}
    ];

    let cursor=0;

    while(cursor<source.length){
      const linkMatch=source.slice(cursor).match(
        /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/i
      );

      if(linkMatch){
        try{
          const url=new URL(linkMatch[2],window.location.origin);

          if(url.protocol==='http:'||url.protocol==='https:'){
            const anchor=document.createElement('a');

            anchor.href=url.href;
            anchor.target='_blank';
            anchor.rel='noopener noreferrer';

            appendProductDescriptionInline(anchor,linkMatch[1]);
            parent.appendChild(anchor);

            cursor+=linkMatch[0].length;
            continue;
          }
        }catch{
          // URL tidak valid akan diperlakukan sebagai teks biasa.
        }
      }

      let matched=null;

      for(const marker of markers){
        if(!source.startsWith(marker.token,cursor))continue;

        const end=source.indexOf(
          marker.token,
          cursor+marker.token.length
        );

        if(end<=cursor+marker.token.length)continue;

        matched={
          ...marker,
          end,
          content:source.slice(
            cursor+marker.token.length,
            end
          )
        };

        break;
      }

      if(matched){
        const element=document.createElement(matched.tag);

        if(matched.plain){
          element.textContent=matched.content;
        }else{
          appendProductDescriptionInline(element,matched.content);
        }

        parent.appendChild(element);
        cursor=matched.end+matched.token.length;
        continue;
      }

      let next=cursor+1;

      while(
        next<source.length &&
        !markers.some(marker=>source.startsWith(marker.token,next)) &&
        !source.startsWith('[',next)
      ){
        next++;
      }

      parent.appendChild(
        document.createTextNode(source.slice(cursor,next))
      );

      cursor=next;
    }
  }

  function enhanceProductDescriptions(){
    document.querySelectorAll(
      '[data-product-description]:not([data-product-description-ready])'
    ).forEach(block=>{
      const lines=String(block.textContent||'')
        .replace(/\r\n?/g,'\n')
        .split('\n');

      const fragment=document.createDocumentFragment();

      const isBlockStart=line=>{
        const trimmed=line.trim();

        return (
          /^```([a-z0-9_-]*)$/i.test(trimmed) ||
          /^#{1,3}\s+/.test(line) ||
          /^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed) ||
          /^\s*>/.test(line) ||
          /^\s*[-+*]\s+/.test(line) ||
          /^\s*\d+[.)]\s+/.test(line)
        );
      };

      const appendLines=(parent,items)=>{
        items.forEach((line,index)=>{
          appendProductDescriptionInline(parent,line);

          if(index<items.length-1){
            parent.appendChild(
              document.createElement('br')
            );
          }
        });
      };

      let index=0;

      while(index<lines.length){
        if(!lines[index].trim()){
          index++;
          continue;
        }

        const fence=lines[index].trim().match(
          /^```([a-z0-9_-]*)$/i
        );

        if(fence){
          index++;

          const codeLines=[];

          while(
            index<lines.length &&
            lines[index].trim()!=='```'
          ){
            codeLines.push(lines[index]);
            index++;
          }

          if(index<lines.length)index++;

          const pre=document.createElement('pre');
          const code=document.createElement('code');

          code.textContent=codeLines.join('\n');
          pre.appendChild(code);
          fragment.appendChild(pre);

          continue;
        }

        const heading=lines[index].match(
          /^(#{1,3})\s+(.+)$/
        );

        if(heading){
          const element=document.createElement(
            'h'+(heading[1].length+2)
          );

          appendProductDescriptionInline(
            element,
            heading[2]
          );

          fragment.appendChild(element);
          index++;
          continue;
        }

        if(
          /^(?:-{3,}|\*{3,}|_{3,})$/.test(
            lines[index].trim()
          )
        ){
          fragment.appendChild(
            document.createElement('hr')
          );

          index++;
          continue;
        }

        const unordered=lines[index].match(
          /^\s*[-+*]\s+(.*)$/
        );

        if(unordered){
          const list=document.createElement('ul');

          while(index<lines.length){
            const item=lines[index].match(
              /^\s*[-+*]\s+(.*)$/
            );

            if(!item)break;

            const li=document.createElement('li');
            appendProductDescriptionInline(li,item[1]);
            list.appendChild(li);
            index++;
          }

          fragment.appendChild(list);
          continue;
        }

        const ordered=lines[index].match(
          /^\s*\d+[.)]\s+(.*)$/
        );

        if(ordered){
          const list=document.createElement('ol');

          while(index<lines.length){
            const item=lines[index].match(
              /^\s*\d+[.)]\s+(.*)$/
            );

            if(!item)break;

            const li=document.createElement('li');
            appendProductDescriptionInline(li,item[1]);
            list.appendChild(li);
            index++;
          }

          fragment.appendChild(list);
          continue;
        }

        if(/^\s*>/.test(lines[index])){
          const quote=document.createElement('blockquote');
          const paragraph=document.createElement('p');
          const quoteLines=[];

          while(
            index<lines.length &&
            /^\s*>/.test(lines[index])
          ){
            quoteLines.push(
              lines[index].replace(/^\s*>\s?/,'')
            );
            index++;
          }

          appendLines(paragraph,quoteLines);
          quote.appendChild(paragraph);
          fragment.appendChild(quote);

          continue;
        }

        const paragraphLines=[lines[index]];
        index++;

        while(
          index<lines.length &&
          lines[index].trim() &&
          !isBlockStart(lines[index])
        ){
          paragraphLines.push(lines[index]);
          index++;
        }

        const paragraph=document.createElement('p');
        appendLines(paragraph,paragraphLines);
        fragment.appendChild(paragraph);
      }

      block.textContent='';
      block.appendChild(fragment);
      block.dataset.productDescriptionReady='1';
    });
  }

  if(document.readyState==='loading'){
    document.addEventListener(
      'DOMContentLoaded',
      ()=>{
        enhancePasswordFields();
        enhanceProductDescriptions();
      },
      {once:true}
    );
  }else{
    enhancePasswordFields();
    enhanceProductDescriptions();
  }


  const pickerSelect=({
    name,
    value='',
    options=[],
    attrs='',
    id=''
  }={})=>{
    const current=String(value??'');

    const selectedOption=
      options.find(
        option=>String(option[0])===current
      )||options[0]||null;

    const label=selectedOption?.[1]||'Pilih';
    const iconUrl=String(selectedOption?.[2]||'');
    const iconName=String(selectedOption?.[3]||'');
    const iconMarkup=iconName
      ?(window.JYYRIcon?.(iconName,'jyyr-select-icon')||'')
      :'';

    return `
      <div class="jyyr-select" data-jyyr-select>
        <input
          type="hidden"
          name="${esc(name)}"
          value="${esc(current)}"
          data-jyyr-select-value
          ${id?`id="${esc(id)}"`:''}
          ${attrs}
        >
        <button
          class="jyyr-select-trigger"
          type="button"
          aria-haspopup="listbox"
          aria-expanded="false"
          data-jyyr-select-trigger
        >
          <span data-jyyr-select-label>
            ${iconMarkup||(iconUrl?`<img class="jyyr-select-icon" src="${esc(iconUrl)}" alt="" aria-hidden="true">`:'')}
            <span>${esc(label)}</span>
          </span>
          <span class="jyyr-select-chevron" aria-hidden="true"></span>
        </button>
        <div
          class="jyyr-select-menu"
          role="listbox"
          data-jyyr-select-menu
        >
          ${options.map(([v,l,optionIconUrl,optionIconName])=>`
            <button
              type="button"
              class="jyyr-select-option"
              role="option"
              data-jyyr-select-option
              data-value="${esc(v)}"
              data-label="${esc(l)}"
              data-icon-url="${esc(optionIconUrl||'')}"
              data-icon-name="${esc(optionIconName||'')}"
            >
              <span class="jyyr-select-option-content">
                ${optionIconName
                  ?(window.JYYRIcon?.(optionIconName,'jyyr-select-icon')||'')
                  :optionIconUrl
                    ?`<img class="jyyr-select-icon" src="${esc(optionIconUrl)}" alt="" aria-hidden="true">`
                    :''}
                <span>${esc(l)}</span>
              </span>
            </button>
          `).join('')}
        </div>
      </div>
    `;
  };

  const categoryIconPicker=(name,value='')=>pickerSelect({
    name,
    value,
    attrs:'data-owner-category-icon',
    options:[
      ['','Pilih Icon'],
      ...Object.keys(window.JYYR?.icons||{}).sort().map(iconName=>[
        iconName,
        iconName,
        '',
        iconName
      ])
    ]
  });

  function productPricingModesMarkup(value='FIXED'){
    const selected=String(value||'FIXED').toUpperCase();

    return `
      <div class="owner-product-pricing-modes"
           role="radiogroup"
           aria-label="Pilih mode harga">
        <label class="owner-product-pricing-option">
          <input type="radio" name="pricing_mode" value="FIXED"
            ${selected==='FIXED'?'checked':''}>
          <span class="owner-product-pricing-label">Harga tetap</span>
          <span class="owner-product-pricing-check" aria-hidden="true">✓</span>
        </label>

        <label class="owner-product-pricing-option">
          <input type="radio" name="pricing_mode" value="VARIANT"
            ${selected==='VARIANT'?'checked':''}>
          <span class="owner-product-pricing-label">Harga per variasi</span>
          <span class="owner-product-pricing-check" aria-hidden="true">✓</span>
        </label>
      </div>
    `;
  }

  function productVariantRowMarkup(variant={},editingExisting=false){
    const iconUrl=String(variant.icon_url||'');
    const iconStatus=variant.icon_pending
      ?'Ikon baru siap diunggah saat produk disimpan.'
      :iconUrl
        ?'Ikon tersimpan. Pilih file baru untuk mengganti.'
        :'Belum ada ikon dipilih.';
    return `
      <div
        class="product-modal-grid owner-product-variant-editor-form"
        data-product-variant-row
        data-product-variant-draft
        data-product-variant-edit-existing="${editingExisting?'1':'0'}"
        data-product-variant-source-id="${esc(variant.icon_source_id||variant.id||'')}"
        data-product-variant-original="${esc(JSON.stringify(variant))}"
      >
        <div class="owner-product-variant-icon-control" data-product-variant-icon-field>
          <div class="owner-product-variant-icon-preview">
            <img
              data-product-variant-icon-preview
              data-current-icon-url="${esc(iconUrl)}"
              alt=""
              ${iconUrl?`src="${esc(iconUrl)}"`:''}
              ${iconUrl?'':'hidden'}
            >
            <span data-product-variant-icon-empty ${iconUrl?'hidden':''}>Icon</span>
          </div>
          <div class="owner-product-variant-icon-content">
            <div class="owner-product-variant-icon-heading">
              <strong>Upload Icon Varian</strong>
              <small class="owner-product-variant-icon-formats">(JPG,PNG,WebP)</small>
            </div>
            <div class="owner-product-variant-icon-meta">
              <small data-product-variant-icon-status>${esc(iconStatus)}</small>
              <small class="owner-product-variant-icon-limit">Maks. 5 MB</small>
            </div>
            ${pickerFile({
              name:'variant_icon',
              accept:'image/jpeg,image/png,image/webp',
              attrs:'data-product-variant-icon-input',
              triggerText:'Pilih File'
            })}
            <progress data-product-variant-icon-progress value="0" max="100" hidden></progress>
          </div>
        </div>
        <div class="owner-product-variant-name-control">
          <button
            class="icon-button owner-product-variant-push"
            type="button"
            data-product-variant-push
            aria-label="Naikkan posisi varian"
            title="Naikkan posisi varian"
          >${window.JYYRIcon?.('upload')||''}</button>
          <label class="field">
            <span>Nama Varian</span>
            <input type="text" data-product-variant-label maxlength="120"
              autocomplete="off" value="${esc(variant.label||'')}">
          </label>
        </div>
        <label class="field">
          <span>Jumlah (opsional)</span>
          <input type="number" data-product-variant-amount min="1" step="1"
            value="${esc(variant.amount==null?'':variant.amount)}">
        </label>
        <label class="field">
          <span>Harga (Rp)</span>
          <input type="number" data-product-variant-price min="0" step="1"
            value="${esc(variant.price==null?'':variant.price)}">
        </label>
        <label class="field">
          <span>Stok</span>
          <input type="number" data-product-variant-stock min="0" step="1"
            value="${esc(variant.stock==null?'':variant.stock)}">
        </label>
        <div class="owner-product-variant-editor-actions">
          <button class="button button-primary" type="button"
            data-product-variant-save>Simpan Varian</button>
          <button class="button button-secondary" type="button"
            data-product-variant-cancel>Batal</button>
        </div>
      </div>
    `;
  }

  const productVariantIconFiles=new WeakMap();

  function productVariantCardMarkup(variant={}){
    const label=String(variant.label||'');
    const amount=variant.amount==null?'':String(variant.amount);
    const price=variant.price==null?'':String(variant.price);
    const stock=variant.stock==null?'':String(variant.stock);
    const iconPath=String(variant.icon_path||'');
    const iconUrl=String(variant.icon_url||'');

    return `
      <article class="owner-product-variant-card"
        data-product-variant-row data-product-variant-card
        data-product-variant-source-id="${esc(variant.icon_source_id||variant.id||'')}"
        data-product-variant-icon-path="${esc(iconPath)}"
        data-product-variant-icon-url="${esc(iconUrl)}">
        <div class="owner-product-variant-card-values">
          <div class="owner-product-variant-card-value">
            <div class="owner-product-variant-name-row">
              <button
                class="icon-button owner-product-variant-push"
                type="button"
                data-product-variant-push
                aria-label="Naikkan posisi varian"
                title="Naikkan posisi varian"
              >${window.JYYRIcon?.('upload')||''}</button>
              <small>Nama Varian</small>
              <button class="button button-secondary" type="button"
                data-product-variant-edit>Edit</button>
            </div>
            <div class="owner-product-variant-name-row owner-product-variant-name-row-value">
              <strong>${esc(label||'—')}</strong>
              <button class="button button-secondary" type="button"
                data-product-variant-remove>Hapus</button>
            </div>
          </div>
          <div class="owner-product-variant-card-value">
            <small>Jumlah</small><strong>${amount===''?'—':esc(amount)}</strong>
          </div>
          <div class="owner-product-variant-card-value">
            <small>Harga</small><strong>${price===''?'—':esc(money(Number(price)))}</strong>
          </div>
          <div class="owner-product-variant-card-value">
            <small>Stok</small><strong>${stock===''?'—':esc(stock)}</strong>
          </div>
        </div>
        ${variant.icon_pending?'<small class="owner-product-variant-icon-pending">Ikon baru siap diunggah saat produk disimpan.</small>':''}
        <input type="hidden" data-product-variant-label value="${esc(label)}">
        <input type="hidden" data-product-variant-amount value="${esc(amount)}">
        <input type="hidden" data-product-variant-price value="${esc(price)}">
        <input type="hidden" data-product-variant-stock value="${esc(stock)}">
      </article>
    `;
  }

  function productVariantEditorMarkup(variants=[],pricingMode='FIXED'){
    const items=Array.isArray(variants)?variants:[];
    const showAddVariant=String(pricingMode||'FIXED').toUpperCase()==='VARIANT';

    return `
      <div
        class="owner-product-variant-layout full"
        data-product-variant-editor
      >
        <section class="product-modal-section full">
          <div class="product-modal-section-title">
            <strong>Daftar Varian</strong>
            <button
              class="button button-secondary"
              type="button"
              data-product-variant-add
              ${showAddVariant?'':'hidden'}
              ${items.length>=100?'disabled':''}
            >Tambah Varian</button>
          </div>

          <small>
            Simpan varian yang sedang diisi sebelum menambahkan varian berikutnya.
            Jumlah bersifat opsional.
          </small>

          <div
            class="owner-product-variant-list"
            data-product-variant-draft-host
          ></div>
        </section>

        <div
          class="owner-product-variant-list"
          data-product-variant-list
        >
          ${items.map(productVariantCardMarkup).join('')}
        </div>
      </div>
    `;
  }

  function readProductVariants(form){
    const rows=[...form.querySelectorAll('[data-product-variant-row]')];
    if(rows.length>100){
      throw new Error('Maksimal 100 varian per produk.');
    }

    const variants=[];
    const labels=new Set();

    for(const [index,row] of rows.entries()){
      const label=String(row.querySelector('[data-product-variant-label]')?.value||'').trim();
      const amountText=String(row.querySelector('[data-product-variant-amount]')?.value||'').trim();
      const priceText=String(row.querySelector('[data-product-variant-price]')?.value||'').trim();
      const stockText=String(row.querySelector('[data-product-variant-stock]')?.value||'').trim();

      if(!label&&!amountText&&priceText===''&&stockText===''){
        if(row.hasAttribute('data-product-variant-draft')){
          throw new Error('Isi Nama Varian, Harga, dan Stok sebelum menyimpan varian.');
        }
        continue;
      }

      if(!label)throw new Error(`Nama varian baris ${index+1} wajib diisi.`);
      if(label.length>120)throw new Error(`Nama varian baris ${index+1} maksimal 120 karakter.`);
      if(priceText===''||stockText===''){
        throw new Error(`Harga dan stok varian baris ${index+1} wajib diisi.`);
      }

      const price=Number(priceText);
      const stock=Number(stockText);
      const amount=amountText===''?null:Number(amountText);

      if(!Number.isSafeInteger(price)||price<0){
        throw new Error(`Harga varian baris ${index+1} tidak valid.`);
      }
      if(!Number.isSafeInteger(stock)||stock<0){
        throw new Error(`Stok varian baris ${index+1} tidak valid.`);
      }
      if(amount!==null&&(!Number.isSafeInteger(amount)||amount<=0)){
        throw new Error(`Jumlah varian baris ${index+1} harus bilangan bulat positif.`);
      }

      const key=label.toLocaleLowerCase('id-ID');
      if(labels.has(key))throw new Error('Nama varian tidak boleh duplikat.');
      labels.add(key);
      variants.push({
        label,amount,price,stock,
        icon_source_id:String(row.dataset.productVariantSourceId||'').trim()||null,
        sort_order:variants.length
      });
    }

    if(!variants.length){
      throw new Error('Tambahkan minimal satu varian untuk mode variasi.');
    }
    return variants;
  }

  function collectProductVariantIconUploads(form){
    return [...form.querySelectorAll('[data-product-variant-card]')]
      .map(card=>({
        card,
        label:String(
          card.querySelector('[data-product-variant-label]')?.value||''
        ).trim(),
        file:productVariantIconFiles.get(card)||
          card.querySelector('[data-product-variant-icon-input]')?.files?.[0]||
          null
      }))
      .filter(item=>item.file&&item.file.size);
  }

  const pickerFile=({
    name,
    accept='',
    attrs='',
    mainClass='',
    statusText='',
    triggerText='Pilih file'
  }={})=>`
    <div
      class="jyyr-file-picker"
      data-jyyr-file-picker
    >
      <input
        class="jyyr-native-file-input"
        data-jyyr-file-input
        name="${esc(name)}"
        type="file"
        accept="${esc(accept)}"
        ${attrs}
      >

      <div class="jyyr-file-picker-main${mainClass?` ${esc(mainClass)}`:''}">
        ${statusText?`
          <div class="jyyr-file-picker-status-row">
            <span
              class="jyyr-file-name"
              data-jyyr-file-name
            >Belum ada file dipilih.</span>
            <small
              class="jyyr-file-thumbnail-status"
              data-thumbnail-status
            >${esc(statusText)}</small>
          </div>
        `:''}

        <button
          type="button"
          class="button button-secondary jyyr-file-trigger"
          data-jyyr-file-trigger
        >${esc(triggerText)}</button>

        ${statusText?'':`
          <span
            class="jyyr-file-name"
            data-jyyr-file-name
          >Belum ada file dipilih.</span>
        `}
      </div>

      <button
        type="button"
        class="button button-secondary jyyr-file-clear"
        data-jyyr-file-clear
        hidden
      >${window.JYYRIcon?.('trash')||''}Hapus</button>
    </div>
  `;

  async function saveRecipientContact(form){
    if(!form.reportValidity())return null;

    const email=form.querySelector('[name="email"]')?.value||'';
    const countryCode=form.querySelector('[name="countryCode"]')?.value||'ID';
    const phone=form.querySelector('[name="phone"]')?.value||'';
    const submit=form.querySelector('button[type="submit"]');

    if(submit){
      submit.disabled=true;
      submit.setAttribute('aria-busy','true');
    }

    try{
      return await api.request('/api/cart/contact',{
        method:'PUT',
        body:{email,countryCode,phone}
      });
    }finally{
      if(submit){
        submit.disabled=false;
        submit.removeAttribute('aria-busy');
      }
    }
  }


  async function hydrateCartBadge(){
    const badges=[...document.querySelectorAll('[data-cart-badge]')];

    if(!badges.length||!api?.request)return;

    try{
      const cart=await api.request('/api/cart');
      const count=(cart?.items||[]).reduce(
        (sum,item)=>sum+Number(item.quantity||0),
        0
      );

      badges.forEach(badge=>{
        badge.textContent=count>99?'99+':String(count);
        badge.hidden=count<=0;
      });
    }catch{
      badges.forEach(badge=>{ badge.hidden=true; });
    }
  }

  async function hydrateNotificationBadge(){
    const badges=[...document.querySelectorAll('[data-notification-badge]')];

    if(!badges.length||!api?.request)return;

    try{
      const result=await api.request('/api/notifications/unread');
      const count=Number(result?.count||0);

      badges.forEach(badge=>{
        badge.textContent=count>99?'99+':String(count);
        badge.hidden=count<=0;
      });
    }catch{
      badges.forEach(badge=>{ badge.hidden=true; });
    }
  }

  if(document.readyState==='loading'){
    document.addEventListener(
      'DOMContentLoaded',
      ()=>{
        hydrateCartBadge();
        hydrateNotificationBadge();
        bindNotificationPage();
      },
      {once:true}
    );
  }else{
    hydrateCartBadge();
    hydrateNotificationBadge();
    bindNotificationPage();
  }


  function bindNotificationPage(){
    const root=document.querySelector('[data-notifications-page]');
    if(!root)return;

    const getBoxes=()=>[
      ...root.querySelectorAll('[data-notification-select]')
    ];

    const syncSelection=()=>{
      const boxes=getBoxes();
      const selected=boxes.filter(box=>box.checked);
      const selectAll=root.querySelector(
        '[data-notification-select-all]'
      );
      const deleteSelected=root.querySelector(
        '[data-notification-delete-selected]'
      );

      const everySelected=
        boxes.length>0 &&
        selected.length===boxes.length;

      if(selectAll){
        selectAll.disabled=boxes.length===0;
        const selectionLabel=
          everySelected
            ? 'Batal pilih semua'
            : 'Pilih semua';

        selectAll.setAttribute('aria-label',selectionLabel);
        selectAll.title=selectionLabel;
        selectAll.innerHTML=
          window.JYYRIcon?.(everySelected?'circle-x':'list-check')||
          selectAll.innerHTML;
        selectAll.setAttribute(
          'aria-pressed',
          everySelected?'true':'false'
        );
      }

      if(deleteSelected){
        deleteSelected.disabled=selected.length===0;
      }
    };

    root.addEventListener('change',event=>{
      if(event.target.closest('[data-notification-select]')){
        syncSelection();
      }
    });

    let pressTimer=null;
    let pressTarget=null;
    let pressPointerId=null;
    let pressStartX=0;
    let pressStartY=0;

    const cancelLongPress=()=>{
      if(pressTimer!==null){
        window.clearTimeout(pressTimer);
      }

      pressTimer=null;
      pressTarget=null;
      pressPointerId=null;
    };

    root.addEventListener('pointerdown',event=>{
      if(root.classList.contains('selection-mode'))return;
      if(event.button!==0)return;

      const card=event.target.closest('.notification-card');

      if(!card || !root.contains(card))return;

      if(event.target.closest(
        'button,input,select,textarea,a,[data-notification-select]'
      )){
        return;
      }

      cancelLongPress();

      pressTarget=card;
      pressPointerId=event.pointerId;
      pressStartX=event.clientX;
      pressStartY=event.clientY;

      pressTimer=window.setTimeout(()=>{
        const target=pressTarget;

        pressTimer=null;
        pressTarget=null;
        pressPointerId=null;

        if(
          !target ||
          !root.contains(target) ||
          root.classList.contains('selection-mode')
        ){
          return;
        }

        const modeButton=root.querySelector(
          '[data-notification-select-mode]'
        );

        if(modeButton){
          modeButton.click();
        }
      },1000);
    });

    root.addEventListener('pointermove',event=>{
      if(
        pressTimer===null ||
        event.pointerId!==pressPointerId
      ){
        return;
      }

      if(
        Math.hypot(
          event.clientX-pressStartX,
          event.clientY-pressStartY
        )>10
      ){
        cancelLongPress();
      }
    });

    root.addEventListener('pointerup',cancelLongPress);
    root.addEventListener('pointercancel',cancelLongPress);
    root.addEventListener('pointerleave',cancelLongPress);

    root.addEventListener('click',event=>{
      if(root.classList.contains('selection-mode'))return;

      const card=event.target.closest('.notification-card');
      if(!card || !root.contains(card))return;

      if(
        event.target.closest(
          'button,input,select,textarea,[data-notification-select]'
        )
      ){
        return;
      }

      const link=card.dataset.notificationLink;

      if(link){
        window.location.href=link;
      }
    });

    syncSelection();
  }

  async function ownerAction(url,body={},method='POST',ok='Selesai'){const r=await api.request(url,{method,body});if(ok)toast.success(ok);return r;}
  let tusLoaderPromise=null;

  function uploadSignedFile(file,signedUrl,{progressEl=null,statusEl=null}={}){
    return new Promise((resolve,reject)=>{
      if(!signedUrl){
        reject(new Error('Signed upload URL tidak tersedia.'));
        return;
      }

      const xhr=new XMLHttpRequest();

      xhr.open('PUT',signedUrl,true);
      xhr.withCredentials=false;
      xhr.timeout=15*60*1000;

      if(file.type){
        xhr.setRequestHeader(
          'content-type',
          file.type
        );
      }

      xhr.upload.onprogress=e=>{
        if(!e.lengthComputable)return;

        const pct=Math.round(
          (e.loaded/e.total)*100
        );

        if(progressEl){
          progressEl.hidden=false;
          progressEl.value=pct;
        }

        if(statusEl){
          statusEl.textContent=
            `Mengunggah… ${pct}% · `+
            `${(e.loaded/1024/1024).toFixed(1)} / `+
            `${(e.total/1024/1024).toFixed(1)} MB`;
        }
      };

      xhr.onload=()=>{
        if(xhr.status>=200 && xhr.status<300){
          if(progressEl){
            progressEl.hidden=false;
            progressEl.value=100;
          }

          if(statusEl){
            statusEl.textContent=
              'Upload Storage selesai. Menyimpan metadata…';
          }

          resolve();
          return;
        }

        reject(
          new Error(
            `Upload Storage gagal (${xhr.status}).`
          )
        );
      };

      xhr.onerror=()=>{
        reject(
          new Error(
            'Koneksi ke Storage terputus saat upload.'
          )
        );
      };

      xhr.ontimeout=()=>{
        reject(
          new Error(
            'Upload Storage timeout. Periksa koneksi lalu coba lagi.'
          )
        );
      };

      xhr.onabort=()=>{
        reject(
          new Error(
            'Upload dibatalkan.'
          )
        );
      };

      xhr.send(file);
    });
  }

  function loadTus(){
    if(window.tus?.Upload)return Promise.resolve(window.tus);
    if(tusLoaderPromise)return tusLoaderPromise;

    tusLoaderPromise=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='https://cdn.jsdelivr.net/npm/tus-js-client@4/dist/tus.min.js';
      script.async=true;

      script.onload=()=>{
        if(window.tus?.Upload)resolve(window.tus);
        else reject(new Error('Library upload resumable gagal dimuat.'));
      };

      script.onerror=()=>{
        reject(new Error('Library upload resumable gagal dimuat.'));
      };

      document.head.appendChild(script);
    });

    return tusLoaderPromise;
  }

  async function uploadOwnerFile(productId,file,{contentType='THUMBNAIL',progressEl=null,statusEl=null,meta={},endpointBase=null}={}){
    if(!file)return null;

    const uploadBase=endpointBase||('/api/owner/products/'+encodeURIComponent(productId));

    const init=await api.request(
      uploadBase+'/upload-init',
      {
        method:'POST',
        body:{
          contentType,
          originalName:file.name||'file',
          mimeType:file.type||'application/octet-stream',
          fileSize:file.size,
          variantId:meta.variantId||null
        }
      }
    );

    if(progressEl){
      progressEl.hidden=false;
      progressEl.value=0;
    }

    if(statusEl){
      statusEl.textContent='Menyiapkan upload ke Storage…';
    }

    if(contentType==='THUMBNAIL'||contentType==='VARIANT_ICON'){
      await uploadSignedFile(
        file,
        init.signedUrl,
        {
          progressEl,
          statusEl
        }
      );
    }else{
      const tus=await loadTus();

      await new Promise((resolve,reject)=>{
        const upload=new tus.Upload(file,{
        endpoint:init.uploadEndpoint,
        retryDelays:[0,3000,5000,10000,20000],
        headers:{
          'x-signature':init.token
        },
        uploadDataDuringCreation:true,
        removeFingerprintOnSuccess:true,
        chunkSize:6*1024*1024,

        metadata:{
          bucketName:init.bucket,
          objectName:init.path,
          contentType:file.type||init.mimeType||'application/octet-stream'
        },

        onError:error=>{
          reject(new Error(error?.message||'Upload Storage gagal.'));
        },

        onProgress:(uploaded,total)=>{
          if(total>0){
            const pct=Math.round(uploaded/total*100);

            if(progressEl)progressEl.value=pct;

            if(statusEl){
              statusEl.textContent=
                `Mengunggah… ${pct}% · `+
                `${(uploaded/1024/1024).toFixed(1)} / `+
                `${(total/1024/1024).toFixed(1)} MB`;
            }
          }
        },

        onSuccess:()=>{
          if(progressEl)progressEl.value=100;

          if(statusEl){
            statusEl.textContent='Upload Storage selesai. Menyimpan metadata…';
          }

          resolve();
        }
      });

        upload.start();
      });
    }

    const completed=await api.request(
      uploadBase+'/upload-complete',
      {
        method:'POST',
        body:{
          contentType,
          path:init.path,
          originalName:file.name||init.originalName,
          mimeType:file.type||init.mimeType||'application/octet-stream',
          fileSize:file.size,
          title:meta.title,
          description:meta.description,
          sortOrder:Number(meta.sortOrder||0),
          isPreview:Boolean(meta.isPreview),
          accessType:meta.accessType||'PURCHASED',
          variantId:meta.variantId||null
        }
      }
    );

    if(statusEl){
      statusEl.textContent='Upload berhasil disimpan.';
    }

    return completed;
  }

  async function uploadProductVariantIcons(productId,uploads,savedVariants){
    const variants=Array.isArray(savedVariants)?savedVariants:[];

    for(const item of uploads){
      const key=item.label.toLocaleLowerCase('id-ID');
      const variant=variants.find(
        candidate=>String(candidate.label||'').toLocaleLowerCase('id-ID')===key
      );

      if(!variant?.id){
        throw new Error(`Varian "${item.label}" tidak ditemukan setelah disimpan.`);
      }

      await uploadOwnerFile(productId,item.file,{
        contentType:'VARIANT_ICON',
        progressEl:item.card.querySelector('[data-product-variant-icon-progress]'),
        statusEl:item.card.querySelector('[data-product-variant-icon-status]'),
        meta:{variantId:variant.id}
      });
    }
  }

  function open(html,onReady){
    const pageHost=document.querySelector('[data-owner-product-page]');

    if(pageHost){
      pageHost.innerHTML=String(html).replace(/data-modal-close/g,'data-owner-editor-back');
    }else{
      window.JYYRModal.open(html);
    }

    onReady?.();
  }


  function ownerContentTypeLabel(type){
    return ({
      FILE:'File / ZIP',
      IMAGE:'Gambar',
      VIDEO:'Video',
      AUDIO:'Audio',
      TEXT:'Teks',
      LINK:'Link'
    })[String(type||'').toUpperCase()]||String(type||'Content');
  }

  function ownerAccessLabel(access){
    return ({
      PURCHASED:'Hanya pembeli',
      PREVIEW:'Preview',
      PUBLIC:'Publik'
    })[String(access||'').toUpperCase()]||String(access||'PURCHASED');
  }

  function ownerContentIsValid(c){
    const type=String(c.type||'').toUpperCase();
    if(['FILE','IMAGE','VIDEO','AUDIO'].includes(type)) return !!c.storage_path;
    if(type==='TEXT') return !!String(c.text_content||'').trim();
    if(type==='LINK') return !!String(c.url||'').trim();
    return false;
  }

  async function openOwnerContentManager(
    productId,
    productName='Produk',
    productStatus='DRAFT',
    hasThumbnail=null,
    editingContentId=null
  ){
    try{
      const r=await api.request('/api/owner/products/'+encodeURIComponent(productId)+'/content');
      const items=Array.isArray(r)?r:(r.items||[]);
      const variants=Array.isArray(r?.variants)?r.variants:[];

      const productThumbnailUrl=
        window.__OWNER_PRODUCT_EDITOR?.id===productId
          ? String(window.__OWNER_PRODUCT_EDITOR.thumbnailUrl||'')
          : '';


      const editingContent=editingContentId
        ? items.find(item=>String(item.id)===String(editingContentId))
        : null;

      if(editingContentId&&!editingContent){
        throw new Error('Content tidak ditemukan.');
      }

      const editingType=String(editingContent?.type||'FILE').toUpperCase();

      const editingVariantLabel=editingContent?.variant_id
        ? `Varian: ${editingContent.variant_label||'khusus'}${editingContent.variant_is_active?'':' (varian lama)'}`
        : 'Konten bersama — semua varian';

      const coverReady=hasThumbnail===null ? null : Boolean(hasThumbnail);
      const validContentCount=items.filter(ownerContentIsValid).length;
      const canPublish=String(productStatus)==='DRAFT'
        && coverReady===true
        && items.length>0
        && validContentCount===items.length;

      const rows=items.length
        ? items.map((c,i)=>{
            const type=String(c.type||'').toUpperCase();
            const access=String(c.access_type||'PURCHASED').toUpperCase();
            const valid=ownerContentIsValid(c);
            const targetVariant=c.variant_id
              ? variants.find(variant=>String(variant.id)===String(c.variant_id))
              : null;
            const iconUrl=c.variant_id
              ? String(targetVariant?.icon_url||productThumbnailUrl)
              : productThumbnailUrl;
            const iconMarkup=iconUrl
              ? `<img src="${esc(iconUrl)}" alt="" loading="lazy">`
              : (window.JYYRIcon?.(type==='LINK'?'plus':'package')||'');
            const variantScope=c.variant_id
              ? `Varian: ${c.variant_label||'khusus'}${c.variant_is_active?'':' (varian lama)'}`
              : 'Bersama semua varian';
            const meta=[
              ownerContentTypeLabel(type),
              ownerAccessLabel(access),
              variantScope,
              c.file_size?`${(Number(c.file_size)/1024/1024).toFixed(2)} MB`:null
            ].filter(Boolean).join(' · ');

            return `
              <article class="owner-content-row ${valid?'is-valid':'is-invalid'}">
                <div class="owner-content-row-main">
                  <div class="owner-content-icon">${iconMarkup}</div>
                  <div class="owner-content-row-copy">
                    <strong>${esc(c.title||('Content '+(i+1)))}</strong>
                    <span>${esc(meta)}</span>
                    ${
                      valid
                        ? `<small class="owner-content-valid">Content siap digunakan.</small>`
                        : `<small class="owner-content-invalid">Content belum lengkap.</small>`
                    }
                  </div>
                </div>

                <div class="owner-content-row-actions">
                  <button
                    class="button button-secondary button-small"
                    type="button"
                    data-owner-content-edit="${esc(c.id)}"
                    data-owner-content-product="${esc(productId)}"
                    data-owner-content-name="${esc(productName)}"
                    data-owner-content-status="${esc(productStatus)}"
                    data-owner-content-has-thumbnail="${coverReady===true?'1':'0'}"
                    aria-label="Edit content"
                    title="Edit content">${window.JYYRIcon?.('edit')||''}
                  </button>

                  <button
                    class="button button-danger button-small"
                    type="button"
                    data-owner-content-delete="${esc(c.id)}"
                    data-owner-content-product="${esc(productId)}"
                    data-owner-content-name="${esc(productName)}"
                    data-owner-content-status="${esc(productStatus)}"
                    data-owner-content-has-thumbnail="${coverReady===true?'1':'0'}"
                    aria-label="Hapus content"
                    title="Hapus content">${window.JYYRIcon?.('trash')||''}
                  </button>
                </div>
              </article>
            `;
          }).join('')
        : `
          <div class="owner-content-empty">
            <div class="owner-content-empty-icon">${window.JYYRIcon?.('package')||''}</div>
            <strong>Belum ada content</strong>
            <p>Tambahkan file, gambar, video, audio, teks, atau link yang akan diberikan kepada pembeli.</p>
          </div>
        `;

      let coverStatus='';
      if(coverReady===true){
        coverStatus=`
          <div class="owner-readiness-card is-ready">
            <span class="owner-readiness-icon">✓</span>
            <div>
              <strong>Cover produk siap</strong>
              <small>Cover sudah tersedia untuk halaman Store.</small>
            </div>
          </div>
        `;
      }else if(coverReady===false){
        coverStatus=`
          <div class="owner-readiness-card is-error">
            <span class="owner-readiness-icon">!</span>
            <div>
              <strong>Cover produk belum ada</strong>
              <small>Kembali ke Edit Produk dan upload cover sebelum publish.</small>
            </div>
          </div>
        `;
      }else{
        coverStatus=`
          <div class="owner-readiness-card">
            <span class="owner-readiness-icon">i</span>
            <div>
              <strong>Status cover belum diketahui</strong>
              <small>Server tetap akan melakukan pemeriksaan saat publish.</small>
            </div>
          </div>
        `;
      }

      const contentReady=items.length>0 && validContentCount===items.length;

      const contentStatus=contentReady
        ? `
          <div class="owner-readiness-card is-ready">
            <span class="owner-readiness-icon">✓</span>
            <div>
              <strong>${items.length} content siap</strong>
              <small>Semua content sudah memiliki data yang diperlukan.</small>
            </div>
          </div>
        `
        : `
          <div class="owner-readiness-card ${items.length?'is-error':''}">
            <span class="owner-readiness-icon">${items.length?'!':'+'}</span>
            <div>
              <strong>${items.length?`${validContentCount} dari ${items.length} content siap`:'Belum ada content'}</strong>
              <small>${items.length?'Periksa content yang bertanda belum lengkap.':'Tambahkan minimal satu content sebelum publish.'}</small>
            </div>
          </div>
        `;

      const publishBlock=String(productStatus)==='DRAFT'
        ? `
          <section class="owner-publish-panel">
            <div class="owner-publish-head">
              <div>
                <span class="product-modal-kicker">Langkah 3 dari 3</span>
                <h3>Publikasikan Produk</h3>
                <p>Produk hanya bisa dipublikasikan jika cover dan content sudah lengkap.</p>
              </div>
              <span class="owner-publish-state ${canPublish?'is-ready':'is-waiting'}">
                ${canPublish?'Siap dipublish':'Belum siap'}
              </span>
            </div>

            <div class="owner-publish-checklist">
              <div class="${coverReady===true?'done':''}">
                <span>${coverReady===true?'✓':'○'}</span>
                <span>Cover produk</span>
              </div>
              <div class="${items.length>0?'done':''}">
                <span>${items.length>0?'✓':'○'}</span>
                <span>Minimal 1 content</span>
              </div>
              <div class="${contentReady?'done':''}">
                <span>${contentReady?'✓':'○'}</span>
                <span>Semua content valid</span>
              </div>
            </div>

            <button
              class="button button-primary button-block owner-publish-button"
              type="button"
              data-owner-publish="${esc(productId)}"
              ${canPublish?'':'disabled'}>
              ${canPublish?'Publikasikan Produk':'Lengkapi Persyaratan Dulu'}
            </button>
          </section>
        `
        : `
          <section class="owner-published-panel">
            <strong>Produk sudah dipublikasikan.</strong>
            <span>Content dan cover dapat dikelola dari halaman produk owner.</span>
          </section>
        `;

      open(`
        <div class="stack-form owner-content-manager">
          <header class="product-modal-head">
            <div class="product-modal-kicker">Owner Store · Langkah 2</div>
            <h2>Content & Publish</h2>
            <p><strong>${esc(productName)}</strong> · Status <strong>${esc(productStatus)}</strong></p>

            <div class="product-flow-steps">
              <span>1. Data Produk</span>
              <span class="active">2. Content</span>
              <span>3. Publish</span>
            </div>
          </header>

          <section class="owner-content-overview">
            <div class="owner-content-overview-item">
              <span class="owner-content-overview-label">Produk</span>
              <strong>${esc(productName)}</strong>
            </div>
            <div class="owner-content-overview-item">
              <span class="owner-content-overview-label">Status</span>
              <strong>${esc(productStatus)}</strong>
            </div>
            <div class="owner-content-overview-item">
              <span class="owner-content-overview-label">Content</span>
              <strong>${items.length}</strong>
            </div>
          </section>

          <section class="owner-readiness-grid">
            ${coverStatus}
            ${contentStatus}
          </section>

          <section class="owner-content-list-section">
            <div class="owner-section-title">
              <div>
                <h3>Content Produk</h3>
                <p>Ini adalah isi yang akan diterima atau dibuka untuk pembeli sesuai aturan akses.</p>
              </div>
              <span class="badge">${items.length} item</span>
            </div>

            <div class="owner-content-list">${rows}</div>
          </section>

          <form
            data-owner-content-form
            data-product-id="${esc(productId)}"
            data-product-name="${esc(productName)}"
            data-product-status="${esc(productStatus)}"
            data-product-has-thumbnail="${coverReady===true?'1':'0'}"
            data-owner-content-id="${esc(editingContent?.id||'')}"
            class="owner-content-form">
            <input type="hidden" name="sort_order" value="${esc(editingContent?.sort_order??0)}">

            <div class="owner-section-title">
              <div>
                <h3>${editingContent?'Edit Content':'Tambah Content'}</h3>
                <p>${editingContent?'Perbarui informasi content. File, tipe, dan target varian akan dipertahankan.':'Pilih jenis content. Form akan menampilkan field yang memang dibutuhkan.'}</p>
              </div>
            </div>

            <div class="owner-content-form-grid">
              <label class="field">
                <span>Jenis Content</span>
                ${editingContent
                  ? `
                    <input type="hidden" name="type" value="${esc(editingType)}" data-owner-content-type>
                    <input type="text" value="${esc(ownerContentTypeLabel(editingType))}" readonly aria-readonly="true">
                  `
                  : pickerSelect({
                      name:'type',
                      value:'FILE',
                      attrs:'data-owner-content-type',
                      options:[
                        ['FILE','File / ZIP'],
                        ['IMAGE','Gambar'],
                        ['VIDEO','Video'],
                        ['AUDIO','Audio'],
                        ['TEXT','Teks'],
                        ['LINK','Link']
                      ]
                    })}
                <small class="field-help" data-owner-content-type-help>
                  Gunakan File untuk ZIP atau PDF yang memang akan diunduh pembeli.
                </small>
              </label>

              <label class="field">
                <span>Judul</span>
                <input name="title" required maxlength="160" value="${esc(editingContent?.title||'')}" placeholder="Contoh: Preset Loading Screen MLBB">
              </label>

              <label class="field full">
                <span>Deskripsi</span>
                <textarea name="description" maxlength="2000" rows="3" placeholder="Jelaskan singkat isi content ini.">${esc(editingContent?.description||'')}</textarea>
              </label>

              <div class="owner-context-field full" data-owner-content-field="file">
                ${editingContent
                  ? `<small class="field-help">File yang sudah tersimpan akan tetap digunakan saat informasi content diperbarui.</small>`
                  : `
                    <label class="field">
                      <span>File</span>
                      ${pickerFile({
        name:'file',
        accept:'.zip,.pdf',
        attrs:'data-owner-content-file'
      })}
                      <small class="field-help">File akan diupload langsung ke Storage dan diverifikasi oleh server.</small>
                    </label>
                  `
                }
              </div>

              <div class="owner-context-field full" data-owner-content-field="text" hidden>
                <label class="field">
                  <span>Isi Teks</span>
                  <textarea name="text_content" maxlength="50000" rows="8" placeholder="Masukkan isi teks yang akan dibaca pembeli.">${esc(editingContent?.text_content||'')}</textarea>
                </label>
              </div>

              <div class="owner-context-field full" data-owner-content-field="url" hidden>
                <label class="field">
                  <span>Link Content</span>
                  <input
                    name="url"
                    type="url"
                    maxlength="2000"
                    value="${esc(editingContent?.url||'')}"
                    placeholder="https://contoh.com/preset">
                  <small class="field-help">Cocok untuk preset Alight Motion atau content lain yang dibagikan melalui link.</small>
                </label>
              </div>

              <label class="field full">
                <span>Akses</span>
                ${pickerSelect({
      name:'access_type',
      value:editingContent?.access_type||'PURCHASED',
      attrs:'data-owner-content-access',
      options:[
        ['PURCHASED','Hanya pembeli'],
        ['PREVIEW','Preview sebelum membeli'],
        ['PUBLIC','Publik']
      ]
    })}
                <small class="field-help" data-owner-content-access-help>
                  Hanya user yang memiliki pembelian terkonfirmasi yang dapat membuka content ini.
                </small>
              </label>

              <label class="field full">
                <span>Target Varian</span>
                ${editingContent
                  ? `
                    <input type="hidden" name="variant_id" value="${esc(editingContent.variant_id||'')}">
                    <input type="text" value="${esc(editingVariantLabel)}" readonly aria-readonly="true">
                  `
                  : pickerSelect({
                      name:'variant_id',
                      value:'',
                      attrs:'data-owner-content-variant',
                      options:[
                        ['','Konten bersama — semua varian'],
                        ...variants.map(variant=>[
                          variant.id,
                          variant.label,
                          variant.icon_url
                        ])
                      ]
                    })}
                <small class="field-help">
                  ${editingContent
                    ? 'Target varian dipertahankan saat mengedit content.'
                    : 'Kosongkan untuk konten bersama. Konten khusus varian hanya bisa diakses pembeli varian tersebut dan harus memakai akses Hanya pembeli.'}
                </small>
              </label>
            </div>

            <progress data-upload-progress value="0" max="100" hidden></progress>
            <div class="owner-upload-status" data-upload-status>${editingContent?'File tersimpan dipertahankan.':'Belum ada upload berjalan.'}</div>

            <div class="product-modal-actions">
              ${editingContent?'<button class="button button-secondary" type="button" data-owner-content-cancel-edit>Batal Edit</button>':''}
              <button class="button button-secondary" type="button" data-modal-close>${window.JYYRIcon?.('circle-x','icon icon-circle-x')||''}Tutup</button>
              <button class="button button-primary" type="submit">${editingContent?'Simpan Perubahan':'Simpan Content'}</button>
            </div>
          </form>

          ${publishBlock}
        </div>
      `,()=>{
        const contentForm=document.querySelector('[data-owner-content-form]');
        syncOwnerContentForm(contentForm);

        if(editingContent){
          contentForm?.scrollIntoView({
            behavior:'smooth',
            block:'start'
          });
        }
      });
    }catch(err){
      toast.error(err.message);
    }
  }
  function formButtons(label='Simpan'){return `<div class="inline-actions"><button class="button button-primary">${esc(label)}</button><button class="button button-secondary" type="button" data-modal-close>${window.JYYRIcon?.('circle-x','icon icon-circle-x')||''}Batal</button></div>`}

  document.addEventListener('change',e=>{
    const pricingModeInput=e.target.closest('input[name="pricing_mode"]');
    if(pricingModeInput){
      const form=pricingModeInput.closest('form');
      const selectedPricingMode=String(
        form?.querySelector('input[name="pricing_mode"]:checked')?.value||'FIXED'
      ).toUpperCase();

      form?.querySelectorAll('[data-product-fixed-pricing-field]').forEach(field=>{
        field.hidden=selectedPricingMode!=='FIXED';

        const input=field.querySelector('input');
        if(input){
          input.disabled=selectedPricingMode!=='FIXED';
        }
      });

      const add=form?.querySelector('[data-product-variant-add]');
      if(add){
        add.hidden=selectedPricingMode!=='VARIANT';
      }

      return;
    }

    const variantIconInput=e.target.closest('[data-product-variant-icon-input]');
    if(variantIconInput){
      const owner=variantIconInput.closest('[data-product-variant-row]');
      const file=variantIconInput.files?.[0]||null;
      const preview=owner?.querySelector('[data-product-variant-icon-preview]');
      const empty=owner?.querySelector('[data-product-variant-icon-empty]');
      const status=owner?.querySelector('[data-product-variant-icon-status]');
      const currentUrl=String(preview?.dataset.currentIconUrl||'');

      const restorePreview=()=>{
        const oldObjectUrl=preview?.dataset.objectUrl;
        if(oldObjectUrl){
          URL.revokeObjectURL(oldObjectUrl);
          delete preview.dataset.objectUrl;
        }

        if(preview){
          if(currentUrl){
            preview.src=currentUrl;
            preview.hidden=false;
          }else{
            preview.removeAttribute('src');
            preview.hidden=true;
          }
        }

        if(empty)empty.hidden=Boolean(currentUrl);
      };

      if(!file){
        if(owner)productVariantIconFiles.delete(owner);

        if(owner?.dataset.productVariantEditExisting==='1'){
          const originalCard=owner
            .closest('[data-product-variant-editor]')
            ?.querySelector('[data-product-variant-editing-card]');
          if(originalCard)productVariantIconFiles.delete(originalCard);
        }

        restorePreview();
        if(status)status.textContent=currentUrl
          ?'Ikon tersimpan. Pilih file baru untuk mengganti.'
          :'Belum ada ikon dipilih.';
        return;
      }

      if(
        !['image/jpeg','image/png','image/webp'].includes(file.type)||
        file.size>5*1024*1024
      ){
        variantIconInput.value='';
        window.JYYRPicker?.syncFile?.(variantIconInput);
        restorePreview();
        if(status)status.textContent='Ikon harus JPG, PNG, atau WebP, maksimal 5 MB.';
        toast.error('Ikon varian harus JPG, PNG, atau WebP dengan ukuran maksimal 5 MB.');
        return;
      }

      if(!owner)return;

      productVariantIconFiles.set(owner,file);
      restorePreview();

      if(preview){
        const objectUrl=URL.createObjectURL(file);
        preview.src=objectUrl;
        preview.dataset.objectUrl=objectUrl;
        preview.hidden=false;
      }

      if(empty)empty.hidden=true;
      if(status)status.textContent=
        `${file.name} · ${(file.size/1024/1024).toFixed(2)} MB`;

      return;
    }

    const variantSelect=e.target.closest('[data-product-variant-select]');
    if(variantSelect){
      const picker=variantSelect.closest('[data-product-variant-picker]');
      const option=[...(picker?.querySelectorAll('[data-jyyr-select-option]')||[])].find(item=>String(item.dataset.value||'')===String(variantSelect.value||''));
      const priceNode=document.querySelector('[data-product-price]');
      const stockNode=document.querySelector('[data-product-stock-count]');
      const stockState=document.querySelector('[data-product-stock-state]');
      const selected=Boolean(variantSelect.value);
      const selectedVariantNode=document.querySelector('[data-product-selected-variant]');
      if(selectedVariantNode){
        const selectedLabel=String(option?.dataset.label||'').trim();
        selectedVariantNode.textContent=selected&&selectedLabel
          ? `${selectedLabel}`
          : '';
        selectedVariantNode.hidden=!(selected&&selectedLabel);
      }
      const selectedIcon=document.querySelector('[data-product-variant-selected-icon]');
      const iconUrl=String(option?.dataset.icon||'');

      if(selectedIcon){
        const defaultIconUrl=String(selectedIcon.dataset.productVariantDefaultSrc||'');
        const nextIconUrl=selected&&iconUrl?iconUrl:defaultIconUrl;

        swapProductDetailImage(selectedIcon,nextIconUrl);
        selectedIcon.hidden=!nextIconUrl;

        if(nextIconUrl){
          selectedIcon.nextElementSibling?.setAttribute('hidden','');
        }else{
          selectedIcon.nextElementSibling?.removeAttribute('hidden');
        }

        const imageOpenButton=document.querySelector('[data-product-image-open]');
        if(imageOpenButton)imageOpenButton.hidden=!nextIconUrl;

        const modalImage=document.querySelector('.product-image-modal-content img');
        if(modalImage){
          swapProductDetailImage(modalImage,nextIconUrl);
        }
      }

      syncProductVariantNavigation();

      const price=Number(option?.dataset.price||0);
      const stock=Number(option?.dataset.stock||0);
      if(priceNode)priceNode.textContent=selected?money(price):'';
      if(stockNode)stockNode.textContent=selected?String(stock):'—';
      if(stockState){
        stockState.textContent=!selected?'':stock>0?'Tersedia':'Habis';
        stockState.classList.toggle('is-available',selected&&stock>0);
        stockState.classList.toggle('is-unavailable',!selected||stock<1);
      }
      return;
    }
    const input=e.target.closest('[data-thumbnail-input]');
    if(!input)return;
    const file=input.files?.[0];
    const scope=input.closest('[data-provider-variant]')||input.closest('form');
    const current=scope?.querySelector('[data-current-thumbnail]');
    const preview=scope?.querySelector('[data-thumbnail-preview]');
    const empty=scope?.querySelector('[data-thumbnail-empty]');
    const status=scope?.querySelector('[data-thumbnail-status]');

    if(!file){
      if(preview)preview.hidden=true;
      if(current)current.hidden=false;
      if(empty)empty.hidden=Boolean(current);
      if(status)status.textContent=current
        ? 'Belum ada perubahan cover.'
        : 'Belum ada thumbnail dipilih.';
      return;
    }

    if(!['image/jpeg','image/png','image/webp'].includes(file.type)){
      input.value='';
      window.JYYRPicker?.syncFile?.(input);
      if(preview)preview.hidden=true;
      if(current)current.hidden=false;
      if(empty)empty.hidden=Boolean(current);
      if(status)status.textContent=current
        ? 'Belum ada perubahan cover.'
        : 'Thumbnail harus JPG, PNG, atau WebP.';
      toast.error('Thumbnail harus JPG, PNG, atau WebP.');
      return;
    }

    if(preview){
      if(preview.dataset.objectUrl)URL.revokeObjectURL(preview.dataset.objectUrl);

      const url=URL.createObjectURL(file);
      preview.src=url;
      preview.dataset.objectUrl=url;
      preview.hidden=false;

      if(current)current.hidden=true;
      if(empty)empty.hidden=true;
    }

    if(status)status.textContent=`${file.name} · ${(file.size/1024/1024).toFixed(2)} MB`;
  });
  function syncOwnerContentForm(form){
    if(!form)return;

    const type=String(
      form.querySelector(
        '[data-owner-content-type]'
      )?.value || 'FILE'
    ).toUpperCase();

    const access=String(
      form.querySelector(
        '[data-owner-content-access]'
      )?.value || 'PURCHASED'
    ).toUpperCase();

    form.querySelectorAll(
      '[data-owner-content-field]'
    ).forEach(field=>{
      const fieldType=String(
        field.dataset.ownerContentField || ''
      );

      const visible=(
        (
          fieldType==='file' &&
          ['FILE','IMAGE','VIDEO','AUDIO'].includes(type)
        ) ||
        (
          fieldType==='text' &&
          type==='TEXT'
        ) ||
        (
          fieldType==='url' &&
          type==='LINK'
        )
      );

      field.hidden=!visible;
    });

    const file=form.querySelector(
      '[data-owner-content-file]'
    );

    const lastType=String(
      form.dataset.ownerContentLastType || ''
    );

    if(file){
      if(
        lastType &&
        lastType!==type
      ){
        file.value='';
      }

      file.accept=(
        type==='FILE'
          ? '.zip,.pdf'
          : type==='IMAGE'
            ? 'image/jpeg,image/png,image/webp'
            : type==='VIDEO'
              ? 'video/mp4,video/webm,video/quicktime'
              : type==='AUDIO'
                ? 'audio/mpeg,audio/wav,audio/ogg,audio/mp4'
                : ''
      );

      file.disabled=![
        'FILE',
        'IMAGE',
        'VIDEO',
        'AUDIO'
      ].includes(type);
    }

    form.dataset.ownerContentLastType=type;

    const help={
      FILE:'Upload ZIP atau PDF yang akan diterima pembeli.',
      IMAGE:'Upload gambar JPG, PNG, atau WebP.',
      VIDEO:'Upload video MP4, WEBM, atau MOV.',
      AUDIO:'Upload audio MP3, WAV, OGG, atau M4A.',
      TEXT:'Isi teks yang dapat dibaca pembeli.',
      LINK:'Gunakan link langsung, misalnya link preset Alight Motion.'
    };

    const typeHelp=form.querySelector(
      '[data-owner-content-type-help]'
    );

    if(typeHelp){
      typeHelp.textContent=
        help[type] || '';
    }

    const accessHelp={
      PURCHASED:
        'Hanya user yang memiliki pembelian terkonfirmasi yang dapat membuka content ini.',
      PREVIEW:
        'Content akan ditandai sebagai preview dan dapat dibuka sebelum pembelian.',
      PUBLIC:
        'Content dapat diakses tanpa entitlement pembelian.'
    };

    const accessHelpEl=form.querySelector(
      '[data-owner-content-access-help]'
    );

    if(accessHelpEl){
      accessHelpEl.textContent=
        accessHelp[access] || '';
    }

    const uploadStatus=form.querySelector(
      '[data-upload-status]'
    );

    if(
      uploadStatus &&
      !uploadStatus.dataset.uploading &&
      !form.dataset.ownerContentId
    ){
      uploadStatus.textContent=
        [
          'FILE',
          'IMAGE',
          'VIDEO',
          'AUDIO'
        ].includes(type)
          ? 'Belum ada upload berjalan.'
          : 'Tidak membutuhkan upload file.';
    }
  }

  document.addEventListener('change',e=>{
    const form=e.target.closest('[data-owner-content-form]');
    if(form && (
      e.target.matches('[data-owner-content-type]') ||
      e.target.matches('[data-owner-content-access]')
    )){
      syncOwnerContentForm(form);
    }
  });

  document.addEventListener('submit',e=>{
    const form=e.target.closest('[data-owner-content-form]');
    if(form)syncOwnerContentForm(form);
  });

  document.querySelectorAll('table').forEach(table=>{const heads=[...table.querySelectorAll('thead th')].map(x=>x.textContent.trim());table.querySelectorAll('tbody tr').forEach(row=>[...row.children].forEach((cell,i)=>{if(heads[i])cell.setAttribute('data-label',heads[i])}));});
  document.addEventListener('input',e=>{
    const bio=e.target.closest('[data-profile-bio]');
    if(!bio)return;

    const counter=bio.form?.querySelector('[data-profile-bio-count]');

    if(counter){
      counter.textContent=String(bio.value.length);
    }
  });

  const authForgotDialog=document.getElementById('auth-forgot-sheet');

  if(
    authForgotDialog&&
    typeof HTMLDialogElement!=='undefined'&&
    !('closedBy' in HTMLDialogElement.prototype)
  ){
    let pointerStartedOutside=false;
    const pointerIsOutside=event=>{
      const rect=authForgotDialog.getBoundingClientRect();
      return event.clientX<rect.left||
        event.clientX>rect.right||
        event.clientY<rect.top||
        event.clientY>rect.bottom;
    };

    authForgotDialog.addEventListener('pointerdown',event=>{
      pointerStartedOutside=pointerIsOutside(event);
    });
    authForgotDialog.addEventListener('pointerup',event=>{
      if(pointerStartedOutside&&pointerIsOutside(event)&&authForgotDialog.open){
        authForgotDialog.close();
      }
      pointerStartedOutside=false;
    });
    authForgotDialog.addEventListener('pointercancel',()=>{
      pointerStartedOutside=false;
    });
  }

  document.addEventListener('click',event=>{
    const opener=event.target.closest('[data-auth-forgot-open]');
    if(opener){
      event.preventDefault();
      const dialog=document.getElementById('auth-forgot-sheet');
      if(dialog&&!dialog.open){
        dialog.showModal();
      }
      return;
    }

    const close=event.target.closest('[data-auth-forgot-close]');
    if(close){
      const dialog=close.closest('dialog');
      if(dialog?.open)dialog.close();
    }
  });

  document.addEventListener('submit',async e=>{
    const form=e.target.closest('[data-ticket-create-form]');
    if(!form)return;

    e.preventDefault();

    const button=form.querySelector('button[type="submit"]');
    const fd=new FormData(form);

    const body={
      category:String(fd.get('category')||'').trim(),
      subject:String(fd.get('subject')||'').trim(),
      priority:String(fd.get('priority')||'NORMAL').trim(),
      message:String(fd.get('message')||'').trim()
    };

    if(button){
      button.disabled=true;
      button.setAttribute('aria-busy','true');
    }

    try{
      await api.request(
        '/api/tickets',
        {
          method:'POST',
          body
        }
      );

      window.JYYRModal.close();
      toast.success('Tiket berhasil dibuat.');
      location.reload();
    }catch(err){
      toast.error(err.message);
    }finally{
      if(button){
        button.disabled=false;
        button.removeAttribute('aria-busy');
      }
    }
  });

  const OWNER_PRODUCT_DELETE_REVEAL=88;
  let ownerProductSwipeGesture=null;
  let ownerProductIgnoreCardClickUntil=0;

  function setOwnerProductSwipeOpen(swipe,isOpen,focusDelete=false){
    if(!swipe)return;

    const card=swipe.querySelector('[data-owner-product-card]');
    const deleteButton=swipe.querySelector('[data-owner-delete-product]');

    card?.classList.remove('is-swipe-dragging');
    card?.style.removeProperty('transform');

    swipe.classList.toggle('is-delete-revealed',isOpen);

    if(deleteButton){
      deleteButton.disabled=!isOpen;
      deleteButton.tabIndex=isOpen?0:-1;
      deleteButton.setAttribute('aria-hidden',isOpen?'false':'true');

      if(isOpen&&focusDelete){
        deleteButton.focus({preventScroll:true});
      }
    }
  }

  function closeOwnerProductSwipeCards(except=null){
    document
      .querySelectorAll('[data-owner-product-swipe].is-delete-revealed')
      .forEach(swipe=>{
        if(swipe!==except){
          setOwnerProductSwipeOpen(swipe,false);
        }
      });
  }

  function dismissOwnerProductActionsSheet(dialog){
    if(!dialog||dialog.dataset.ownerSheetClosing==='1')return;

    const backdrop=dialog.closest('[data-modal-backdrop]');
    dialog.dataset.ownerSheetClosing='1';

    const finish=event=>{
      if(
        event &&
        (event.target!==dialog||event.propertyName!=='transform')
      )return;

      dialog.removeEventListener('transitionend',finish);
      window.JYYRModal.close();
    };

    dialog.addEventListener('transitionend',finish);
    dialog.style.transition='transform .22s cubic-bezier(.4,0,.2,1)';

    if(backdrop){
      backdrop.style.transition='background .22s ease';
    }

    requestAnimationFrame(()=>{
      dialog.style.transform='translate3d(0,100%,0)';

      if(backdrop){
        backdrop.style.background='rgba(0,0,0,0)';
      }
    });
  }

  function openOwnerProductActionsSheet(card){
    const template=card.querySelector(
      'template[data-owner-product-actions]'
    );

    if(!template||!template.innerHTML.trim())return;

    closeOwnerProductSwipeCards();

    const name=
      card.dataset.ownerProductName||
      card.querySelector('.owner-product-card-title')?.textContent||
      'Produk';

    window.JYYRModal.open(`
      <div class="owner-product-sheet-content">
        <button
          class="owner-product-sheet-handle"
          type="button"
          data-owner-product-sheet-handle
          aria-label="Tarik ke bawah atau ketuk untuk menutup"
        ><span aria-hidden="true"></span></button>

        <h2 class="owner-product-sheet-title">${esc(name)}</h2>

        ${template.innerHTML}
      </div>
    `,'owner-product-actions-sheet');

    const dialog=document.querySelector(
      '#modal-root .owner-product-actions-sheet'
    );
    const handle=dialog?.querySelector(
      '[data-owner-product-sheet-handle]'
    );

    if(!dialog||!handle)return;

    const backdrop=dialog.closest('[data-modal-backdrop]');
    backdrop?.classList.add('owner-product-actions-backdrop');
    let startY=null;
    let moved=false;

    const restoreSheet=()=>{
      dialog.style.transition='transform .22s cubic-bezier(.22,1,.36,1)';
      dialog.style.transform='translate3d(0,0,0)';

      if(backdrop){
        backdrop.style.transition='background .22s ease';
        backdrop.style.background='';
      }
    };

    handle.addEventListener('pointerdown',event=>{
      if(event.button!==0)return;

      startY=event.clientY;
      moved=false;
      dialog.style.transition='none';
      handle.setPointerCapture(event.pointerId);
    });

    handle.addEventListener('pointermove',event=>{
      if(startY===null)return;

      const distance=Math.max(0,event.clientY-startY);

      if(distance>6)moved=true;

      dialog.style.transform=`translate3d(0,${distance}px,0)`;

      if(backdrop){
        const progress=Math.min(
          1,
          distance/Math.max(1,dialog.offsetHeight)
        );
        backdrop.style.background=
          `rgba(0,0,0,${.76*(1-progress)})`;
      }
    });

    handle.addEventListener('pointerup',event=>{
      if(startY===null)return;

      const distance=Math.max(0,event.clientY-startY);
      startY=null;

      if(moved){
        handle.dataset.ownerProductSheetDragged='1';
      }

      if(distance>=72){
        dismissOwnerProductActionsSheet(dialog);
      }else{
        restoreSheet();
      }
    });

    handle.addEventListener('pointercancel',()=>{
      if(startY===null)return;
      startY=null;
      restoreSheet();
    });

    handle.addEventListener('click',event=>{
      if(handle.dataset.ownerProductSheetDragged==='1'){
        delete handle.dataset.ownerProductSheetDragged;
        event.preventDefault();
        return;
      }

      dismissOwnerProductActionsSheet(dialog);
    });
  }

  if(document.querySelector('[data-owner-product-swipe]')){
    document.addEventListener('pointerdown',event=>{
      if(event.button!==0)return;

      const card=event.target.closest('[data-owner-product-card]');
      if(!card)return;

      if(
        event.target.closest(
          'button,a,input,textarea,select,[contenteditable="true"]'
        )
      )return;

      const swipe=card.closest('[data-owner-product-swipe]');
      if(!swipe)return;

      closeOwnerProductSwipeCards(swipe);

      const isOpen=swipe.classList.contains('is-delete-revealed');
      const offset=isOpen?-OWNER_PRODUCT_DELETE_REVEAL:0;

      ownerProductSwipeGesture={
        card,
        swipe,
        pointerId:event.pointerId,
        startX:event.clientX,
        startY:event.clientY,
        baseX:offset,
        currentX:offset,
        horizontal:false
      };
    });

    document.addEventListener('pointermove',event=>{
      const gesture=ownerProductSwipeGesture;

      if(!gesture||event.pointerId!==gesture.pointerId)return;

      const deltaX=event.clientX-gesture.startX;
      const deltaY=event.clientY-gesture.startY;

      if(!gesture.horizontal){
        if(Math.abs(deltaX)<8&&Math.abs(deltaY)<8)return;

        if(Math.abs(deltaY)>=Math.abs(deltaX)){
          ownerProductSwipeGesture=null;
          return;
        }

        gesture.horizontal=true;
      }

      gesture.currentX=Math.min(
        0,
        Math.max(
          -OWNER_PRODUCT_DELETE_REVEAL,
          gesture.baseX+deltaX
        )
      );

      gesture.card.classList.add('is-swipe-dragging');
      gesture.card.style.transform=
        `translate3d(${gesture.currentX}px,0,0)`;
    });

    const finishOwnerProductSwipe=(event,cancelled=false)=>{
      const gesture=ownerProductSwipeGesture;

      if(!gesture||event.pointerId!==gesture.pointerId)return;

      ownerProductSwipeGesture=null;

      if(!gesture.horizontal)return;

      if(!cancelled){
        ownerProductIgnoreCardClickUntil=Date.now()+500;
      }

      const shouldOpen=cancelled
        ? gesture.baseX<=-OWNER_PRODUCT_DELETE_REVEAL/2
        : gesture.currentX<=-OWNER_PRODUCT_DELETE_REVEAL/2;

      setOwnerProductSwipeOpen(gesture.swipe,shouldOpen);
    };

    document.addEventListener('pointerup',event=>{
      finishOwnerProductSwipe(event,false);
    });

    document.addEventListener('pointercancel',event=>{
      finishOwnerProductSwipe(event,true);
    });
  }

  document.addEventListener('click',event=>{
    if(event.target.closest('[data-owner-delete-product]'))return;
    if(event.target.closest('#modal-root'))return;

    const card=event.target.closest('[data-owner-product-card]');

    if(!card){
      closeOwnerProductSwipeCards();
      return;
    }

    if(Date.now()<ownerProductIgnoreCardClickUntil){
      ownerProductIgnoreCardClickUntil=0;
      event.preventDefault();
      return;
    }

    if(
      event.target.closest(
        'button,a,input,textarea,select,[contenteditable="true"]'
      )
    )return;

    const swipe=card.closest('[data-owner-product-swipe]');
    if(!swipe)return;

    if(swipe.classList.contains('is-delete-revealed')){
      setOwnerProductSwipeOpen(swipe,false);
      return;
    }

    closeOwnerProductSwipeCards(swipe);
    openOwnerProductActionsSheet(card);
  });

  document.addEventListener('keydown',event=>{
    const swipe=event.target.closest('[data-owner-product-swipe]');
    if(!swipe)return;

    const card=swipe.querySelector('[data-owner-product-card]');
    if(!card)return;

    if(
      event.key==='Escape'&&
      swipe.classList.contains('is-delete-revealed')
    ){
      event.preventDefault();
      setOwnerProductSwipeOpen(swipe,false);
      card.focus();
      return;
    }

    if(event.target!==card)return;

    if(event.key==='ArrowLeft'){
      event.preventDefault();
      closeOwnerProductSwipeCards(swipe);
      setOwnerProductSwipeOpen(swipe,true,true);
      return;
    }

    if(event.key==='Enter'||event.key===' '){
      event.preventDefault();
      openOwnerProductActionsSheet(card);
    }
  });

  document.addEventListener('click',async e=>{
    const editorBack=e.target.closest('[data-owner-editor-back]');
    if(editorBack){
      e.preventDefault();
      location.href='/owner/products';
      return;
    }

    const pushVariant=e.target.closest('[data-product-variant-push]');
    if(pushVariant){
      const row=pushVariant.closest('[data-product-variant-row]');
      const section=row?.closest('[data-product-variant-editor]');
      const list=section?.querySelector('[data-product-variant-list]');
      if(!row||!list)return;

      if(row.hasAttribute('data-product-variant-draft')){
        const originalCard=list.querySelector('[data-product-variant-editing-card]');

        if(originalCard){
          const previous=originalCard.previousElementSibling;
          if(previous)list.insertBefore(originalCard,previous);
        }else{
          const currentCount=Math.max(
            0,
            Math.floor(Number(row.dataset.productVariantPushUpCount)||0)
          );
          row.dataset.productVariantPushUpCount=String(currentCount+1);
        }
      }else{
        const previous=row.previousElementSibling;
        if(previous)list.insertBefore(row,previous);
      }
      return;
    }

    const addVariant=e.target.closest('[data-product-variant-add]');

    if(addVariant){
      const section=addVariant.closest('[data-product-variant-editor]');
      const list=section?.querySelector('[data-product-variant-list]');
      const draftHost=section?.querySelector('[data-product-variant-draft-host]');
      if(!section||!list||!draftHost)return;

      if(draftHost.querySelector('[data-product-variant-draft]')){
        toast.error('Simpan atau batalkan varian yang sedang diedit terlebih dahulu.');
        return;
      }

      if(list.querySelectorAll('[data-product-variant-card]').length>=100){
        toast.error('Maksimal 100 varian per produk.');
        addVariant.disabled=true;
        return;
      }

      draftHost.insertAdjacentHTML('beforeend',productVariantRowMarkup());
      addVariant.hidden=true;
      draftHost.querySelector('[data-product-variant-label]')?.focus();
      return;
    }

    const saveVariant=e.target.closest('[data-product-variant-save]');
    if(saveVariant){
      const row=saveVariant.closest('[data-product-variant-draft]');
      const section=row?.closest('[data-product-variant-editor]');
      const list=section?.querySelector('[data-product-variant-list]');
      const form=row?.closest('form');
      if(!row||!section||!list||!form)return;

      try{
        const rows=[...form.querySelectorAll('[data-product-variant-row]')];
        const values=readProductVariants(form);
        const variant=values[rows.indexOf(row)];
        if(!variant)throw new Error('Data varian tidak dapat dibaca.');

        const originalCard=list.querySelector('[data-product-variant-editing-card]');
        const originalIndex=originalCard
          ?[...list.querySelectorAll('[data-product-variant-card]')].indexOf(originalCard)
          :-1;
        const pushUpCount=Math.max(
          0,
          Math.floor(Number(row.dataset.productVariantPushUpCount)||0)
        );
        const stagedIcon=productVariantIconFiles.get(row)||
          row.querySelector('[data-product-variant-icon-input]')?.files?.[0]||
          (originalCard?productVariantIconFiles.get(originalCard)||null:null);
        const iconPath=originalCard?.dataset.productVariantIconPath||variant.icon_path||'';
        const iconUrl=originalCard?.dataset.productVariantIconUrl||variant.icon_url||'';
        const oldObjectUrl=row.querySelector('[data-product-variant-icon-preview]')?.dataset.objectUrl;

        if(oldObjectUrl)URL.revokeObjectURL(oldObjectUrl);
        row.remove();

        const savedVariant={
          ...variant,
          icon_path:iconPath,
          icon_url:iconUrl,
          icon_pending:Boolean(stagedIcon)
        };
        let nextCard=null;

        if(originalCard){
          originalCard.outerHTML=productVariantCardMarkup(savedVariant);
          nextCard=list.querySelectorAll('[data-product-variant-card]')[originalIndex]||null;
        }else{
          const cards=[...list.querySelectorAll('[data-product-variant-card]')];
          const insertIndex=Math.max(0,cards.length-pushUpCount);
          const beforeCard=cards[insertIndex]||null;
          const markup=productVariantCardMarkup(savedVariant);

          if(beforeCard){
            beforeCard.insertAdjacentHTML('beforebegin',markup);
          }else{
            list.insertAdjacentHTML('beforeend',markup);
          }

          nextCard=list.querySelectorAll('[data-product-variant-card]')[insertIndex]||null;
        }

        if(stagedIcon&&nextCard){
          productVariantIconFiles.set(nextCard,stagedIcon);
        }

        const add=section.querySelector('[data-product-variant-add]');
        if(add){
          add.hidden=false;
          add.disabled=list.querySelectorAll('[data-product-variant-card]').length>=100;
        }
      }catch(err){
        toast.error(err.message);
      }
      return;
    }

    const editVariant=e.target.closest('[data-product-variant-edit]');
    if(editVariant){
      const row=editVariant.closest('[data-product-variant-card]');
      const section=row?.closest('[data-product-variant-editor]');
      const list=section?.querySelector('[data-product-variant-list]');
      const draftHost=section?.querySelector('[data-product-variant-draft-host]');
      if(!row||!section||!list||!draftHost)return;

      if(draftHost.querySelector('[data-product-variant-draft]')){
        toast.error('Simpan atau batalkan varian yang sedang diedit terlebih dahulu.');
        return;
      }

      const amountText=String(
        row.querySelector('[data-product-variant-amount]')?.value||''
      ).trim();
      const variant={
        label:String(row.querySelector('[data-product-variant-label]')?.value||'').trim(),
        amount:amountText===''?null:Number(amountText),
        price:Number(row.querySelector('[data-product-variant-price]')?.value),
        stock:Number(row.querySelector('[data-product-variant-stock]')?.value),
        icon_path:row.dataset.productVariantIconPath||null,
        icon_url:row.dataset.productVariantIconUrl||null,
        icon_source_id:row.dataset.productVariantSourceId||null,
        icon_pending:Boolean(productVariantIconFiles.get(row)),
        sort_order:[...list.querySelectorAll('[data-product-variant-card]')].indexOf(row)
      };

      const stagedIcon=productVariantIconFiles.get(row)||null;
      row.hidden=true;
      row.removeAttribute('data-product-variant-row');
      row.setAttribute('data-product-variant-editing-card','');

      draftHost.insertAdjacentHTML('beforeend',productVariantRowMarkup(variant,true));
      const draftRow=draftHost.querySelector('[data-product-variant-draft]');

      if(stagedIcon&&draftRow){
        productVariantIconFiles.set(draftRow,stagedIcon);
        const preview=draftRow.querySelector('[data-product-variant-icon-preview]');
        if(preview){
          const objectUrl=URL.createObjectURL(stagedIcon);
          preview.src=objectUrl;
          preview.dataset.objectUrl=objectUrl;
          preview.hidden=false;
        }

        const empty=draftRow.querySelector('[data-product-variant-icon-empty]');
        if(empty)empty.hidden=true;

        const picker=draftRow.querySelector('[data-jyyr-file-picker]');
        picker?.classList.add('has-file');

        const filename=picker?.querySelector('[data-jyyr-file-name]');
        if(filename)filename.textContent=stagedIcon.name;

        const clearButton=picker?.querySelector('[data-jyyr-file-clear]');
        if(clearButton)clearButton.hidden=false;

        const status=draftRow.querySelector('[data-product-variant-icon-status]');
        if(status)status.textContent='Ikon baru siap diunggah saat produk disimpan.';
      }

      const add=section.querySelector('[data-product-variant-add]');
      if(add)add.hidden=true;
      draftHost.querySelector('[data-product-variant-label]')?.focus();
      return;
    }

    const cancelVariant=e.target.closest('[data-product-variant-cancel]');
    if(cancelVariant){
      const row=cancelVariant.closest('[data-product-variant-draft]');
      const section=row?.closest('[data-product-variant-editor]');
      const list=section?.querySelector('[data-product-variant-list]');
      if(!row||!section||!list)return;

      const objectUrl=row.querySelector('[data-product-variant-icon-preview]')?.dataset.objectUrl;
      if(objectUrl)URL.revokeObjectURL(objectUrl);

      if(row.dataset.productVariantEditExisting==='1'){
        const originalCard=list.querySelector('[data-product-variant-editing-card]');
        if(!originalCard){
          toast.error('Card varian asli tidak ditemukan.');
          return;
        }

        row.remove();
        originalCard.hidden=false;
        originalCard.removeAttribute('data-product-variant-editing-card');
        originalCard.setAttribute('data-product-variant-row','');
      }else{
        row.remove();
      }

      const add=section.querySelector('[data-product-variant-add]');
      if(add){
        add.hidden=false;
        add.disabled=list.querySelectorAll('[data-product-variant-card]').length>=100;
      }
      return;
    }

    const removeVariant=e.target.closest('[data-product-variant-remove]');
    if(removeVariant){
      const row=removeVariant.closest('[data-product-variant-card]');
      const section=row?.closest('[data-product-variant-editor]');
      const list=section?.querySelector('[data-product-variant-list]');
      if(!row||!section||!list)return;

      row.remove();
      const add=section.querySelector('[data-product-variant-add]');
      if(add){
        add.hidden=false;
        add.disabled=list.querySelectorAll('[data-product-variant-card]').length>=100;
      }
      return;
    }

    const profileEdit=
      e.target.closest('[data-profile-edit-open]');

    if(profileEdit){

      const template=
        document.getElementById('profile-edit-template');

      if(template && window.JYYRModal?.open){
        window.JYYRModal.open(
          template.innerHTML
        );
      }

      return;
    }


    const openTicket=e.target.closest('[data-open-ticket-form]');
    if(openTicket){

      const priorityOptions=[
        ['LOW','Rendah'],
        ['NORMAL','Normal'],
        ['HIGH','Tinggi'],
        ['URGENT','Mendesak']
      ];

      window.JYYRModal?.open(`
        <form class="stack-form" data-ticket-create-form>
          <div>
            <div class="eyebrow">Bantuan</div>
            <h2 style="margin:4px 0 5px">Buat Tiket</h2>
            <p class="muted" style="margin:0">
              Jelaskan masalahmu agar tim support dapat membantu.
            </p>
          </div>

          <label class="field">
            <span>Kategori</span>
            <input
              name="category"
              type="text"
              maxlength="40"
              minlength="2"
              required
              autocomplete="off"
              placeholder="Contoh: Pembayaran"
            >
          </label>

          <label class="field">
            <span>Subjek</span>
            <input
              name="subject"
              type="text"
              maxlength="120"
              minlength="3"
              required
              autocomplete="off"
              placeholder="Ringkas masalahmu"
            >
          </label>

          <label class="field">
            <span>Prioritas</span>
            ${pickerSelect({
              name:'priority',
              value:'NORMAL',
              options:priorityOptions
            })}
          </label>

          <label class="field">
            <span>Pesan</span>
            <textarea
              name="message"
              rows="6"
              maxlength="10000"
              minlength="2"
              required
              placeholder="Jelaskan masalah secara detail..."
            ></textarea>
          </label>

          <div class="inline-actions">
            <button
              class="button button-secondary"
              type="button"
              data-modal-close
            >Batal</button>

            <button
              class="button button-primary"
              type="submit"
            >Buat Tiket</button>
          </div>
        </form>
      `);

      return;
    }

    const retry=e.target.closest('[data-retry]'); if(retry){location.reload();return}
    const searchRetry=e.target.closest('[data-search-retry]'); if(searchRetry){search();return}
    const openUrl=e.target.closest('[data-open-content-url]'); if(openUrl){window.open(openUrl.dataset.openContentUrl,'_blank','noopener');return}

    const buy=e.target.closest('[data-buy-now]'); if(buy){const selector=document.querySelector('[data-product-variant-select]');const variantId=selector?.value||null;if(selector&&!variantId){toast.error('Pilih nominal produk terlebih dahulu.');return}buy.disabled=true;try{location.href='/checkout?buy_now='+encodeURIComponent(buy.dataset.buyNow)+(variantId?'&variant_id='+encodeURIComponent(variantId):'')}catch(err){toast.error(err.message);buy.disabled=false}}
    const add=e.target.closest('[data-add-cart]'); if(add){const selector=document.querySelector('[data-product-variant-select]');const variantId=selector?.value||null;if(selector&&!variantId){toast.error('Pilih nominal produk terlebih dahulu.');return}add.disabled=true;try{await api.request('/api/cart',{method:'POST',body:{productId:add.dataset.addCart,quantity:1,...(variantId?{variantId}:{})}});toast.success('Produk ditambahkan ke keranjang.');await hydrateCartBadge();}catch(err){toast.error(err.message)}finally{add.disabled=false}}
    const rm=e.target.closest('[data-cart-remove]'); if(rm){try{await api.request('/api/cart/'+rm.dataset.cartRemove,{method:'DELETE'});location.reload()}catch(err){toast.error(err.message)}}
    const clearCart=e.target.closest('[data-cart-clear]'); if(clearCart){if(!(await window.JYYRModal.confirm('Kosongkan keranjang? Semua item akan dihapus.')))return;clearCart.disabled=true;try{await api.request('/api/cart',{method:'DELETE'});toast.success('Keranjang dikosongkan.');location.reload()}catch(err){toast.error(err.message)}finally{clearCart.disabled=false}}
    const minus=e.target.closest('[data-cart-minus]'),plus=e.target.closest('[data-cart-plus]');
    if(minus||plus){
      const btn=minus||plus;
      const id=btn.dataset[minus?'cartMinus':'cartPlus'];
      const card=btn.closest('.cart-item');
      const qtyNode=card?.querySelector('.quantity span');
      const lineNode=card?.querySelector('[data-cart-line-total]');
      const controls=card?.querySelectorAll('.quantity .icon-button')||[];
      const current=Number(qtyNode?.textContent||0);
      const qty=current+(plus?1:-1);

      if(qty<1)return;

      controls.forEach(x=>x.disabled=true);
      card?.setAttribute('aria-busy','true');

      try{
        await api.request(
          '/api/cart/'+encodeURIComponent(id),
          {
            method:'PUT',
            body:{quantity:qty}
          }
        );

        const updated=await api.request('/api/cart');
        const item=(updated?.items||[]).find(
          x=>String(x.id)===String(id)
        );

        if(item){
          if(qtyNode)qtyNode.textContent=String(item.quantity);
          if(lineNode)lineNode.textContent=money(item.lineTotal);
        }

        const totalNode=document.querySelector(
          '[data-cart-summary-total]'
        );

        if(totalNode){
          totalNode.textContent=money(updated?.total||0);
        }

        await hydrateCartBadge();
      }catch(err){
        toast.error(err.message);
      }finally{
        controls.forEach(x=>x.disabled=false);
        card?.removeAttribute('aria-busy');
      }
    }
    const amount=e.target.closest('[data-deposit-amount]');if(amount){document.querySelectorAll('[data-deposit-amount]').forEach(x=>x.classList.remove('selected'));amount.classList.add('selected');const custom=document.getElementById('deposit-custom');if(custom)custom.value=Number(amount.dataset.depositAmount).toLocaleString('id-ID')}
    const read=e.target.closest('[data-read-notification]');
    if(read){
      try{
        await api.request(
          '/api/notifications/'+
          read.dataset.readNotification+
          '/read',
          {method:'PUT'}
        );

        read.closest('.notification-card')?.classList.remove('unread');
        read.remove();
        await hydrateNotificationBadge();
      }catch(err){
        toast.error(err.message);
      }

      return;
    }

    const selectMode=e.target.closest('[data-notification-select-mode]');
    if(selectMode){
      const root=selectMode.closest('[data-notifications-page]');

      if(root){
        const enabled=
          !root.classList.contains('selection-mode');

        root.classList.toggle(
          'selection-mode',
          enabled
        );

        const selectionModeLabel=
          enabled
            ? 'Batal pilih'
            : 'Pilih notifikasi';

        selectMode.setAttribute('aria-label',selectionModeLabel);
        selectMode.title=selectionModeLabel;
        selectMode.innerHTML=
          window.JYYRIcon?.(enabled?'circle-x':'layers')||
          selectMode.innerHTML;

        selectMode.setAttribute(
          'aria-pressed',
          enabled?'true':'false'
        );

        if(!enabled){
          root
            .querySelectorAll('[data-notification-select]')
            .forEach(box=>{
              box.checked=false;
            });
        }

        const selectAll=
          root.querySelector('[data-notification-select-all]');

        const deleteSelected=
          root.querySelector('[data-notification-delete-selected]');

        if(selectAll){
          selectAll.hidden=!enabled;
        }

        if(deleteSelected){
          deleteSelected.hidden=!enabled;
          deleteSelected.disabled=true;
        }
        const readAllAction=root.querySelector('[data-notification-read-all]');
        const deleteAllAction=root.querySelector('[data-notification-delete-all]');

        if(readAllAction){
          readAllAction.hidden=!enabled;
        }

        if(deleteAllAction){
          deleteAllAction.hidden=!enabled;
        }
      }

      return;
    }

    const selectAll=e.target.closest(
      '[data-notification-select-all]'
    );

    if(selectAll){
      const root=
        selectAll.closest('[data-notifications-page]');

      if(root){
        const boxes=[
          ...root.querySelectorAll(
            '[data-notification-select]'
          )
        ];

        const shouldSelect=
          boxes.length>0 &&
          boxes.some(box=>!box.checked);

        boxes.forEach(box=>{
          box.checked=shouldSelect;
        });

        const selectionLabel=
          shouldSelect
            ? 'Batal pilih semua'
            : 'Pilih semua';

        selectAll.setAttribute('aria-label',selectionLabel);
        selectAll.title=selectionLabel;
        selectAll.innerHTML=
          window.JYYRIcon?.(shouldSelect?'circle-x':'list-check')||
          selectAll.innerHTML;

        selectAll.setAttribute(
          'aria-pressed',
          shouldSelect?'true':'false'
        );

        const deleteSelected=
          root.querySelector(
            '[data-notification-delete-selected]'
          );

        if(deleteSelected){
          deleteSelected.disabled=!shouldSelect;
        }
      }

      return;
    }

    const readAll=e.target.closest(
      '[data-notification-read-all]'
    );

    if(readAll){
      readAll.disabled=true;

      try{
        await api.request(
          '/api/notifications/read-all',
          {method:'PUT'}
        );

        toast.success(
          'Semua notifikasi telah ditandai sebagai dibaca.'
        );

        location.reload();
      }catch(err){
        toast.error(err.message);
        readAll.disabled=false;
      }

      return;
    }

    const deleteSelected=e.target.closest(
      '[data-notification-delete-selected]'
    );

    if(deleteSelected){
      const root=
        deleteSelected.closest(
          '[data-notifications-page]'
        );

      const ids=root
        ? [
            ...root.querySelectorAll(
              '[data-notification-select]:checked'
            )
          ].map(box=>box.value)
        : [];

      if(!ids.length){
        toast.error(
          'Pilih minimal satu notifikasi.'
        );
        return;
      }

      const confirmed=
        await window.JYYRModal.confirm(
          `Hapus ${ids.length} notifikasi yang dipilih?`
        );

      if(!confirmed)return;

      deleteSelected.disabled=true;

      try{
        await api.request(
          '/api/notifications/delete-selected',
          {
            method:'POST',
            body:{ids}
          }
        );

        toast.success(
          `${ids.length} notifikasi berhasil dihapus.`
        );

        location.reload();
      }catch(err){
        toast.error(err.message);
        deleteSelected.disabled=false;
      }

      return;
    }

    const deleteAll=e.target.closest(
      '[data-notification-delete-all]'
    );

    if(deleteAll){
      const confirmed=
        await window.JYYRModal.confirm(
          'Hapus semua pesan notifikasi dari daftar kamu?'
        );

      if(!confirmed)return;

      deleteAll.disabled=true;

      try{
        await api.request(
          '/api/notifications',
          {method:'DELETE'}
        );

        toast.success(
          'Semua pesan berhasil dihapus.'
        );

        location.reload();
      }catch(err){
        toast.error(err.message);
        deleteAll.disabled=false;
      }

      return;
    }
    const tab=e.target.closest('[data-tab-target]');if(tab){const name=tab.dataset.tabTarget;document.querySelectorAll('.tab').forEach(x=>x.classList.remove('active'));document.querySelectorAll('.tab-panel').forEach(x=>x.classList.remove('active'));tab.classList.add('active');document.querySelector(`[data-tab="${name}"]`)?.classList.add('active')}
    const dep=e.target.closest('[data-deposit-submit]');
    if(dep){
      const v=Number(String(document.getElementById('deposit-custom')?.value||'').replace(/\D/g,''))||0;
      if(v<1000)return toast.error('Minimum deposit Rp1.000.');

      const depositAction=beginIdempotentAction('deposit',String(v));
      dep.disabled=true;

      try{
        const r=await api.request('/api/deposit',{
          method:'POST',
          body:{
            amount:v,
            idempotencyKey:depositAction.key,
            returnUrl:location.origin+'/deposit'
          }
        });

        if(r.paymentUrl){
          completeIdempotentAction(depositAction);
          location.href=r.paymentUrl;
        }else{
          completeIdempotentAction(depositAction);
          toast.success('Deposit dibuat.');
        }
      }catch(err){
        toast.error(err.message);
      }finally{
        dep.disabled=false;
      }
    }
    const checkoutRemove=e.target.closest('[data-checkout-remove]');
    if(checkoutRemove){
      const id=checkoutRemove.dataset.checkoutRemove;

      if(!id)return;

      const confirmed=await window.JYYRModal.confirm(
        'Hapus item ini dari keranjang?'
      );

      if(!confirmed)return;

      checkoutRemove.disabled=true;

      try{
        await api.request(
          '/api/cart/'+encodeURIComponent(id),
          {method:'DELETE'}
        );

        toast.success('Item dihapus dari keranjang.');
        location.reload();
      }catch(err){
        toast.error(err.message);
        checkoutRemove.disabled=false;
      }

      return;
    }

    const checkout=e.target.closest('[data-checkout-confirm]');
    if(checkout){
      const isDwigitalCheckout=checkout.dataset.dwigitalCheckout==='1';

      if(checkout.dataset.checkoutReady!=='1'){
        toast.error(
          isDwigitalCheckout
            ? 'Detail checkout tidak lengkap. Periksa kembali varian dan target.'
            : 'Kontak penerima belum lengkap. Lengkapi email dan WhatsApp penerima terlebih dahulu.'
        );
        return;
      }

      const method=
        document.querySelector(
          'input[name="paymentMethod"]:checked'
        )?.value||(isDwigitalCheckout?'GATEWAY':'BALANCE');

      const checkoutAction=beginIdempotentAction(
        'checkout',
        JSON.stringify({
          checkoutIntent:checkout.dataset.checkoutIntent ||
            JSON.stringify({
              buyNowProductId:checkout.dataset.buyNowProduct||null,
              buyNowVariantId:checkout.dataset.buyNowVariant||null
            })
        })
      );

      checkout.disabled=true;

      try{
        const r=isDwigitalCheckout
          ? await api.request(
              '/api/dwigital/orders',
              {
                method:'POST',
                body:{
                  type:checkout.dataset.dwigitalType,
                  productId:checkout.dataset.dwigitalProductId,
                  variantId:checkout.dataset.dwigitalVariantId,
                  target:checkout.dataset.dwigitalTarget,
                  targetZone:checkout.dataset.dwigitalTargetZone||undefined,
                  idempotencyKey:checkoutAction.key,
                  paymentMethod:method,
                  returnUrl:location.origin+'/orders'
                }
              }
            )
          : await api.request(
              '/api/orders',
              {
                method:'POST',
                body:{
                  idempotencyKey:checkoutAction.key,
                  paymentMethod:method,
                  returnUrl:location.origin+'/orders',
                  ...(checkout.dataset.buyNowProduct
                    ? {buyNowProductId:checkout.dataset.buyNowProduct}
                    : {}),
                  ...(checkout.dataset.buyNowVariant
                    ? {buyNowVariantId:checkout.dataset.buyNowVariant}
                    : {})
                }
              }
            );

        const createdPayment=r.payment?.payment;
        let destination;

        if(
          String(createdPayment?.provider || '').toLowerCase()==='buatqris' &&
          createdPayment?.id
        ){
          // Biarkan halaman JYYR memantau status pembayaran.
          destination=
            '/payment/'+
            encodeURIComponent(createdPayment.public_id || createdPayment.id);
        }else if(r.payment?.paymentUrl){
          destination=r.payment.paymentUrl;
        }else{
          destination=
            '/orders/'+
            encodeURIComponent(r.order.id)+
            '?review=1';
        }

        completeIdempotentAction(checkoutAction);
        location.href=destination;
      }catch(err){
        toast.error(err.message);
      }finally{
        checkout.disabled=false;
      }
    }

    const download=e.target.closest('[data-download-content]');if(download){download.disabled=true;try{const r=await api.request('/api/download/'+download.dataset.downloadContent);if(r.url)window.open(r.url,'_blank','noopener');else if(r.content?.type==='TEXT')toast.success('Content teks tersedia di halaman.');else toast.error('Secure URL tidak tersedia.')}catch(err){toast.error(err.message)}finally{download.disabled=false}}
    const service=e.target.closest('[data-service-order]');if(service){open(`<form data-service-order-form class="stack-form"><h2>Pesan ${esc(service.dataset.serviceName)}</h2><p class="muted">Harga ${money(service.dataset.servicePrice)} akan dipotong dari saldo setelah konfirmasi.</p><input type="hidden" name="serviceId" value="${esc(service.dataset.serviceOrder)}"><label class="field"><span>Username (opsional)</span><input name="username"></label><label class="field"><span>URL (opsional)</span><input name="url" type="url"></label><label class="field"><span>Quantity</span><input name="quantity" type="number" min="1" value="1"></label><label class="field"><span>Target (opsional)</span><input name="target"></label><label class="field"><span>Notes</span><textarea name="notes"></textarea></label>${formButtons('Konfirmasi Service')}</form>`)}

    const dep2=e.target.closest('[data-owner-create]');if(dep2){const section=dep2.dataset.ownerCreate;if(section==='products'&&location.pathname==='/owner/products'){location.href='/owner/products/create_produk';return;}const forms={
      categories:`<form data-owner-category-form class="stack-form"><h2>Tambah Kategori / Subkategori</h2><label class="field"><span>Nama Kategori</span><input name="name" required maxlength="80"></label><label class="field"><span>Icon Kategori</span>${categoryIconPicker('icon_key')}</label><label class="field"><span>Subkategori</span><input name="subcategory" maxlength="80"></label><label class="field"><span>Icon Subkategori</span>${categoryIconPicker('subcategory_icon_key')}</label><label class="field"><span>Slug (opsional)</span><input name="slug" maxlength="100"></label><label class="switch-row"><span>Aktif</span><input type="checkbox" name="is_active" checked></label>${formButtons()}</form>`,
      products:`<form data-owner-product-form class="product-form-modal">
  <div class="product-modal-head">
    <div class="product-modal-kicker">Owner Store · Langkah 1</div>
    <h2>Data Utama Produk</h2>
    <p>Lengkapi informasi dasar dan <strong>Cover Produk</strong>. Produk disimpan sebagai <strong>DRAFT</strong> sebelum dipublikasikan.</p>
    <div class="product-flow-steps"><span class="active">1. Data Produk</span><span>2. Content</span><span>3. Publish</span></div>
  </div>

${productPricingModesMarkup('FIXED')}

  <section class="product-modal-section">
    <div class="product-modal-section-title">
      <strong>Cover Produk</strong>
      <span class="badge">JPG · PNG · WEBP</span>
    </div>

    <div class="product-thumbnail-box">
      <div
        class="product-thumbnail-preview-stage"
        data-thumbnail-stage
      >
        <div
          class="product-thumbnail-empty"
          data-thumbnail-empty
        >Preview Thumbnail</div>

        <img
          class="product-thumbnail-preview"
          data-thumbnail-preview
          alt="Preview thumbnail"
          hidden
        >
      </div>

      <div class="product-upload-info">
        <strong>Pilih gambar produk</strong>
        <small>Gunakan gambar yang jelas agar produk terlihat bagus di halaman Store.</small>
        ${pickerFile({
  name:'thumbnail',
  accept:'image/jpeg,image/png,image/webp',
  attrs:'data-thumbnail-input',
  mainClass:'jyyr-file-picker-main-cover',
  statusText:'Belum ada thumbnail dipilih.'
})}
        <progress data-thumbnail-progress value="0" max="100" hidden></progress>
      </div>
    </div>
  </section>

  <section class="product-modal-section">
    <div class="product-modal-section-title">
      <strong>Informasi Produk</strong>
    </div>

    <div class="product-modal-grid">
      <label class="field full">
        <span>Nama Produk</span>
        <input name="name" required placeholder="Contoh: Alight Motion Premium">
      </label>

      <label class="field">
        <span>Slug</span>
        <input name="slug" placeholder="Opsional">
      </label>

      <label class="field">
        <span>Subkategori</span>
        ${pickerSelect({
      name:'category_id',
      value:'',
      options:[
        ['','Tanpa subkategori'],
        ...(window.__OWNER_CATEGORIES||[])
          .filter(c=>!!c.parent_id)
          .map(c=>{
            const categoryParent=(window.__OWNER_CATEGORIES||[]).find(
              parent=>String(parent.id)===String(c.parent_id)
            );
            return [c.id,categoryParent?categoryParent.name+' → '+c.name:c.name,'',c.icon_key||'category-management'];
          })
      ]
    })}
      </label>

      <label class="field" data-product-fixed-pricing-field>
        <span>Harga</span>
        <input name="price" type="number" min="0" required placeholder="10000">
      </label>

      <label class="field" data-product-fixed-pricing-field>
        <span>Stock</span>
        <input name="stock" type="number" min="0" required placeholder="10">
      </label>



      <label class="field full">
        <span>Description</span>
        <textarea name="description" rows="4" placeholder="Deskripsi singkat produk..."></textarea>
        <small class="field-help">
          Format: *tebal*, **tebal**, _miring_, _*tebal miring*_, ~coret~, &#96;kode&#96;, dan &#96;&#96;&#96;blok kode&#96;&#96;&#96;.
          Format tambahan: # Judul, ## Subjudul, - daftar, 1. daftar, &gt; kutipan, ---, dan [teks](https://contoh.com).
        </small>
      </label>
    </div>
  </section>

  ${productVariantEditorMarkup()}

  <section class="product-modal-section product-flow-note">
    <strong>Setelah disimpan</strong>
    <span>Produk masuk ke <b>DRAFT</b>. Lanjutkan ke <b>Kelola Content</b>, tambahkan barang yang akan diterima pembeli, lalu Publish.</span>
  </section>

  <div class="product-modal-actions">
    <button class="button button-primary" type="submit">Simpan Produk</button>
  </div>
</form>`,
      services:`<form data-owner-service-form class="stack-form"><h2>Tambah Service</h2><label class="field"><span>Nama</span><input name="name" required></label><label class="field"><span>Kategori</span><input name="category"></label><label class="field"><span>Harga</span><input name="price" type="number" min="0"></label><label class="field"><span>Icon key (SVG semantic)</span><input name="icon_key" value="settings" maxlength=40></label><label class="field"><span>Urutan</span><input name="sort_order" type="number" value="0" min="0"></label><label class="field"><span>Description</span><textarea name="description"></textarea></label><label class="field"><span>Requirements JSON</span><textarea name="requirements">{}</textarea></label><label class="switch-row"><span>Aktif</span><input type="checkbox" name="is_active" checked></label>${formButtons()}</form>`,
      faq:`<form data-owner-faq-form class="stack-form"><h2>Tambah FAQ</h2><label class="field"><span>Category</span><input name="category" required></label><label class="field"><span>Question</span><input name="question" required></label><label class="field"><span>Answer</span><textarea name="answer" required></textarea></label><label class="switch-row"><span>Published</span><input type="checkbox" name="is_published" checked></label>${formButtons()}</form>`,
      information:`<form data-owner-info-form class="stack-form"><h2>Tambah Information</h2><label class="field"><span>Type</span>${pickerSelect({
      name:'type',
      value:'ANNOUNCEMENT',
      options:[
        ['ANNOUNCEMENT','ANNOUNCEMENT'],
        ['BANNER','BANNER'],
        ['PROMOTION','PROMOTION'],
        ['MAINTENANCE_NOTICE','MAINTENANCE_NOTICE'],
        ['SYSTEM_NOTICE','SYSTEM_NOTICE']
      ]
    })}</label><label class="field"><span>Title</span><input name="title" required></label><label class="field"><span>Body</span><textarea name="body" required></textarea></label><label class="switch-row"><span>Published</span><input type="checkbox" name="is_published" checked></label>${formButtons()}</form>`}[section]; if(forms)open(forms)}

    const ep=e.target.closest('[data-owner-edit-product]');
    if(ep){
      let d;
      try{d=JSON.parse(ep.dataset.ownerEditProduct)}catch{return}
      const isVariantPricing=String(d.pricing_mode||'FIXED').toUpperCase()==='VARIANT';

      if(location.pathname==='/owner/products'&&!ep.hasAttribute('data-owner-product-editor-launch')){
        location.href='/owner/products/edit_produk?id='+encodeURIComponent(d.id);
        return;
      }

      open(`
        <form data-owner-product-edit class="product-form-modal">

          <div class="product-modal-head">
            <div class="product-modal-kicker">Owner Store · Data Produk</div>
            <h2>Edit Produk</h2>
            <p>Perubahan data produk tidak otomatis mengubah status publish.</p>
          </div>

          <input type="hidden" name="id" value="${esc(d.id)}">

          ${productPricingModesMarkup(d.pricing_mode||'FIXED')}

          <section class="product-modal-section">
            <div class="product-modal-section-title">
              <strong>Cover Produk</strong>
              <span class="badge">JPG · PNG · WEBP</span>
            </div>

            <div class="product-thumbnail-box">
              <div
                class="product-thumbnail-preview-stage"
                data-thumbnail-stage
              >
                ${d.thumbnail_url
                  ? `<img
                      class="product-thumbnail-preview"
                      data-current-thumbnail
                      src="${esc(d.thumbnail_url)}"
                      alt="Cover produk saat ini"
                    >`
                  : `<div
                      class="product-thumbnail-empty"
                      data-thumbnail-empty
                    >Preview Thumbnail</div>`
                }

                <img
                  class="product-thumbnail-preview"
                  data-thumbnail-preview
                  alt="Preview cover baru"
                  hidden
                >
              </div>

              <div class="product-upload-info">
                <strong>${d.thumbnail_url?'Ganti cover produk':'Upload cover produk'}</strong>
                <small>Gunakan gambar utama yang jelas untuk tampilan Store.</small>
                ${pickerFile({
  name:'thumbnail',
  accept:'image/jpeg,image/png,image/webp',
  attrs:'data-thumbnail-input',
  mainClass:'jyyr-file-picker-main-cover',
  statusText:'Belum ada perubahan cover.'
})}
                <progress data-thumbnail-progress value="0" max="100" hidden></progress>
              </div>
            </div>
          </section>

          <section class="product-modal-section">
            <div class="product-modal-section-title">
              <strong>Informasi Produk</strong>
            </div>

            <div class="product-modal-grid">
              <label class="field full">
                <span>Nama Produk</span>
                <input name="name" value="${esc(d.name)}" required maxlength="160">
              </label>

              <label class="field">
                <span>Slug</span>
                <input name="slug" value="${esc(d.slug||'')}" maxlength="140">
              </label>

              <label class="field">
                <span>Subkategori</span>
                ${pickerSelect({
      name:'category_id',
      value:d.category_id||'',
      options:[
        ['','Tanpa subkategori'],
        ...(window.__OWNER_CATEGORIES||[])
          .filter(c=>!!c.parent_id || String(c.id)===String(d.category_id))
          .map(c=>{
            const categoryParent=(window.__OWNER_CATEGORIES||[]).find(
              parent=>String(parent.id)===String(c.parent_id)
            );
            const categoryLabel=categoryParent
              ? categoryParent.name+' → '+c.name
              : 'Kategori lama · '+c.name;
            return [c.id,categoryLabel,'',c.icon_key||'category-management'];
          })
      ]
    })}
              </label>

              <label class="field" data-product-fixed-pricing-field ${isVariantPricing?'hidden':''}>
                <span>Harga</span>
                <input name="price" type="number" min="0" value="${Number(d.price)||0}" ${isVariantPricing?'disabled':''}>
              </label>

              <label class="field" data-product-fixed-pricing-field ${isVariantPricing?'hidden':''}>
                <span>Stok / Kuota</span>
                <input name="stock" type="number" min="0" value="${Number(d.stock)||0}" ${isVariantPricing?'disabled':''}>
              </label>



              <label class="field full">
                <span>Deskripsi</span>
                <textarea name="description" rows="5" maxlength="5000">${esc(d.description||'')}</textarea>
                <small class="field-help">
                  Format: *tebal*, **tebal**, _miring_, _*tebal miring*_, ~coret~, &#96;kode&#96;, dan &#96;&#96;&#96;blok kode&#96;&#96;&#96;.
                  Format tambahan: # Judul, ## Subjudul, - daftar, 1. daftar, &gt; kutipan, ---, dan [teks](https://contoh.com).
                </small>
              </label>
            </div>
          </section>

          ${productVariantEditorMarkup(d.variants||[],d.pricing_mode||'FIXED')}

          <div class="product-modal-actions">
            <button class="button button-secondary" type="button" data-modal-close>${window.JYYRIcon?.('circle-x','icon icon-circle-x')||''}Batal</button>
            <button class="button button-primary" type="submit">Simpan Perubahan</button>
          </div>
        </form>
      `);
    }

    const content=e.target.closest('[data-owner-content]');
    if(content){
      if(location.pathname==='/owner/products'){
        location.href='/owner/products/content_produk?id='+encodeURIComponent(content.dataset.ownerContent);
        return;
      }

      await openOwnerContentManager(
        content.dataset.ownerContent,
        content.dataset.ownerProductName||'Produk',
        content.dataset.ownerProductStatus||'DRAFT',
        content.dataset.ownerHasThumbnail==='1'
      );
    }

    const contentCancelEdit=e.target.closest('[data-owner-content-cancel-edit]');
    if(contentCancelEdit){
      const form=contentCancelEdit.closest('[data-owner-content-form]');
      if(form){
        await openOwnerContentManager(
          form.dataset.productId,
          form.dataset.productName||'Produk',
          form.dataset.productStatus||'DRAFT',
          form.dataset.productHasThumbnail==='1'
        );
      }
      return;
    }

    const contentEdit=e.target.closest('[data-owner-content-edit]');
    if(contentEdit){
      await openOwnerContentManager(
        contentEdit.dataset.ownerContentProduct,
        contentEdit.dataset.ownerContentName||'Produk',
        contentEdit.dataset.ownerContentStatus||'DRAFT',
        contentEdit.dataset.ownerContentHasThumbnail==='1',
        contentEdit.dataset.ownerContentEdit
      );
      return;
    }

    const contentDelete=e.target.closest('[data-owner-content-delete]');if(contentDelete){if(!(await window.JYYRModal.confirm('Hapus content ini?')))return;try{await ownerAction('/api/owner/products/'+encodeURIComponent(contentDelete.dataset.ownerContentProduct)+'/content/'+encodeURIComponent(contentDelete.dataset.ownerContentDelete),{},'DELETE','Content dihapus.');await openOwnerContentManager(contentDelete.dataset.ownerContentProduct,contentDelete.dataset.ownerContentName||'Produk',contentDelete.dataset.ownerContentStatus||'DRAFT',contentDelete.dataset.ownerContentHasThumbnail==='1')}catch(err){toast.error(err.message)}}
    const productPush=e.target.closest('[data-owner-product-push]');
    if(productPush){
      const id=encodeURIComponent(productPush.dataset.ownerProductPush||'');
      if(!id)return;

      productPush.disabled=true;

      try{
        await ownerAction(
          '/api/owner/products/'+id+'/push',
          {},
          'POST',
          'Posisi produk diperbarui.'
        );
        location.reload();
      }catch(err){
        toast.error(err.message);
        productPush.disabled=false;
      }
      return;
    }

    const publish=e.target.closest('[data-owner-publish]');if(publish){if(!(await window.JYYRModal.confirm('Publish produk ini?')))return;try{await ownerAction('/api/owner/products/'+publish.dataset.ownerPublish+'/publish',{},'POST','Produk dipublish.');location.reload()}catch(err){toast.error(err.message)}}
    const unpublish=e.target.closest('[data-owner-unpublish]');if(unpublish){if(!(await window.JYYRModal.confirm('Unpublish produk ini?')))return;try{await ownerAction('/api/owner/products/'+unpublish.dataset.ownerUnpublish+'/unpublish',{},'POST','Produk di-unpublish.');location.reload()}catch(err){toast.error(err.message)}}
    const dup=e.target.closest('[data-owner-duplicate]');if(dup){if(!(await window.JYYRModal.confirm('Duplikat produk ini?')))return;try{await ownerAction('/api/owner/products/'+dup.dataset.ownerDuplicate+'/duplicate',{},'POST','Produk diduplikasi.');location.reload()}catch(err){toast.error(err.message)}}
    const delp=e.target.closest('[data-owner-delete-product]');
    if(delp){
      const id=encodeURIComponent(delp.dataset.ownerDeleteProduct);
      const isArchived=delp.dataset.ownerDeleteStatus==='ARCHIVED';
      const confirmMessage=isArchived
        ? 'Hapus produk ini sepenuhnya? Produk dengan riwayat transaksi atau unduhan tidak dapat dihapus.'
        : 'Hapus produk ini ke arsip? Data transaksi tidak dihapus.';

      if(!(await window.JYYRModal.confirm(confirmMessage)))return;

      try{
        if(isArchived){
          await ownerAction(
            '/api/owner/products/'+id+'/delete',
            {},
            'DELETE',
            'Produk dihapus sepenuhnya.'
          );
        }else{
          await ownerAction(
            '/api/owner/products/'+id+'/archive',
            {},
            'POST',
            'Produk diarsipkan.'
          );
        }

        location.reload();
      }catch(err){
        toast.error(err.message);
      }
    }
    const user=e.target.closest('[data-owner-user]');if(user){const id=user.dataset.ownerUser,status=user.dataset.ownerStatus,role=user.dataset.ownerRole;open(`<div class="stack-form"><h2>Kelola ${esc(user.dataset.ownerUsername)}</h2><p class="muted">Status: ${esc(status)} · Role: ${esc(role)}</p><div class="button-grid"><button class="button button-secondary" data-user-ban="${id}">Ban</button><button class="button button-secondary" data-user-unban="${id}">Unban</button><button class="button button-secondary" data-user-suspend="${id}">Suspend</button><button class="button button-secondary" data-user-unsuspend="${id}">Unsuspend</button><button class="button button-secondary" data-user-reset="${id}">Reset Sessions</button><button class="button button-danger" data-user-delete="${id}">${window.JYYRIcon?.('trash')||''}Delete (Anonymize)</button></div><label class="field"><span>Role</span>${pickerSelect({
      name:'owner_role',
      value:role,
      id:'user-role-select',
      options:[
        ['USER','USER'],
        ['MODERATOR','MODERATOR'],
        ['ADMIN','ADMIN'],
        ['OWNER','OWNER']
      ]
    })}</label><button class="button button-primary" data-user-role="${id}">Change Role</button></div>`)}
    const deleteCat=e.target.closest('[data-owner-delete-category]');if(deleteCat){if(!(await window.JYYRModal.confirm('Hapus kategori ini? Produk yang menggunakan kategori ini akan tetap ada tanpa kategori.')))return;deleteCat.disabled=true;try{await ownerAction('/api/owner/categories/'+encodeURIComponent(deleteCat.dataset.ownerDeleteCategory),{},'DELETE','Kategori dihapus.');location.reload()}catch(err){toast.error(err.message);deleteCat.disabled=false}}

    const providerCategoryEdit=e.target.closest('[data-owner-provider-category-edit]');
    if(providerCategoryEdit){
      const d=providerCategoryEdit.dataset;

      open(`<form data-provider-category-form class="stack-form">
        <h2>Edit kategori provider</h2>
        <input type="hidden" name="categoryKey" value="${esc(d.categoryKey)}">
        <input type="hidden" name="catalogType" value="${d.categoryIsPlatform!==undefined?'sprintpedia':''}">
        <label class="field">
          <span>Nama kategori</span>
          <input name="name" value="${esc(d.categoryName)}" required minlength="2" maxlength="100">
        </label>
        <label class="field">
          <span>Icon kategori</span>
          ${categoryIconPicker('iconKey',d.categoryIconKey||'')}
        </label>
        <label class="field">
          <span>Urutan</span>
          <input name="sortOrder" type="number" min="0" max="100000" step="1" value="${esc(d.categorySortOrder)}" required>
        </label>
        ${d.categoryIsPlatform==='true'?'':`<label class="field"><span>Platform tampilan</span><div class="jyyr-select" data-jyyr-select><input type="hidden" name="platformKey" value="${esc(d.categoryPlatformKey||'sprintpedia-unmapped')}" data-jyyr-select-value><button class="jyyr-select-trigger" type="button" aria-haspopup="listbox" aria-expanded="false" data-jyyr-select-trigger><span data-jyyr-select-label></span><span class="jyyr-select-chevron" aria-hidden="true"></span></button><div class="jyyr-select-menu" role="listbox" data-jyyr-select-menu>${[['sprintpedia-unmapped','Belum Dipetakan'],['sprintpedia-platform-tiktok','TikTok'],['sprintpedia-platform-instagram','Instagram'],['sprintpedia-platform-facebook','Facebook'],['sprintpedia-platform-youtube','YouTube'],['sprintpedia-platform-spotify','Spotify'],['sprintpedia-platform-telegram','Telegram'],['sprintpedia-platform-shopee','Shopee']].map(([value,label])=>`<button type="button" class="jyyr-select-option" role="option" data-jyyr-select-option data-value="${value}" data-label="${label}">${label}</button>`).join('')}</div></div></label>`}
        <label class="switch-row">
          <span>Aktif</span>
          <input name="isActive" type="checkbox" ${d.categoryIsActive==='true'?'checked':''}>
        </label>
        ${formButtons()}
      </form>`);
    }

    const editCat=e.target.closest('[data-owner-edit-category]');if(editCat){let d;try{d=JSON.parse(editCat.dataset.ownerEditCategory)}catch{return}const parentCategory=d.parent_id?(window.__OWNER_CATEGORIES||[]).find(c=>String(c.id)===String(d.parent_id)):null;const editParent=parentCategory||d;const isSubcategory=!!parentCategory;open(`<form data-owner-category-edit class="stack-form"><h2>Edit Kategori / Subkategori</h2><input type="hidden" name="id" value="${esc(d.id)}"><label class="field"><span>Nama Kategori</span><input name="name" value="${esc(editParent.name)}" required maxlength="80"></label><label class="field"><span>Icon Kategori</span>${categoryIconPicker('icon_key',editParent.icon_key||'')}</label><label class="field"><span>Subkategori</span><input name="subcategory" value="${esc(isSubcategory?d.name:'')}" ${isSubcategory?'required':''} maxlength="80"></label><label class="field"><span>Icon Subkategori</span>${categoryIconPicker('subcategory_icon_key',isSubcategory?d.icon_key||'':'')}</label><label class="field"><span>Slug (opsional)</span><input name="slug" value="${esc(editParent.slug||'')}" maxlength="100"></label><label class="switch-row"><span>Aktif</span><input type="checkbox" name="is_active" ${d.is_active?'checked':''}></label>${formButtons()}</form>`)}
    const editSvc=e.target.closest('[data-owner-edit-service]');if(editSvc){let d;try{d=JSON.parse(editSvc.dataset.ownerEditService)}catch{return}open(`<form data-owner-service-edit class="stack-form"><h2>Edit Service</h2><input type="hidden" name="id" value="${esc(d.id)}"><label class="field"><span>Nama</span><input name="name" value="${esc(d.name)}" required></label><label class="field"><span>Kategori</span><input name="category" value="${esc(d.category||'')}"></label><label class="field"><span>Harga</span><input name="price" type="number" value="${Number(d.price)||0}" min="0"></label><label class="field"><span>Description</span><textarea name="description">${esc(d.description||'')}</textarea></label><label class="switch-row"><span>Aktif</span><input type="checkbox" name="is_active" ${d.is_active?'checked':''}></label>${formButtons()}</form>`)}
    const editFaq=e.target.closest('[data-owner-edit-faq]');if(editFaq){let d;try{d=JSON.parse(editFaq.dataset.ownerEditFaq)}catch{return}open(`<form data-owner-faq-edit class="stack-form"><h2>Edit FAQ</h2><input type="hidden" name="id" value="${esc(d.id)}"><label class="field"><span>Category</span><input name="category" value="${esc(d.category)}"></label><label class="field"><span>Question</span><input name="question" value="${esc(d.question)}"></label><label class="field"><span>Answer</span><textarea name="answer">${esc(d.answer)}</textarea></label><label class="switch-row"><span>Published</span><input type="checkbox" name="is_published" ${d.is_published?'checked':''}></label>${formButtons()}</form>`)}
    const editInfo=e.target.closest('[data-owner-edit-info]');if(editInfo){let d;try{d=JSON.parse(editInfo.dataset.ownerEditInfo)}catch{return}open(`<form data-owner-info-edit class="stack-form"><h2>Edit Information</h2><input type="hidden" name="id" value="${esc(d.id)}"><label class="field"><span>Type</span><input name="type" value="${esc(d.type)}"></label><label class="field"><span>Title</span><input name="title" value="${esc(d.title)}"></label><label class="field"><span>Body</span><textarea name="body">${esc(d.body)}</textarea></label><label class="switch-row"><span>Published</span><input type="checkbox" name="is_published" ${d.is_published?'checked':''}></label>${formButtons()}</form>`)}

    const b=e.target.closest('[data-user-ban]');if(b&&await window.JYYRModal.confirm('Ban user ini?')){try{await ownerAction('/api/owner/users/'+b.dataset.userBan+'/ban');location.reload()}catch(err){toast.error(err.message)}}
    const ub=e.target.closest('[data-user-unban]');if(ub){try{await ownerAction('/api/owner/users/'+ub.dataset.userUnban+'/unban');location.reload()}catch(err){toast.error(err.message)}}
    const su=e.target.closest('[data-user-suspend]');if(su&&await window.JYYRModal.confirm('Suspend user ini?')){try{await ownerAction('/api/owner/users/'+su.dataset.userSuspend+'/suspend');location.reload()}catch(err){toast.error(err.message)}}
    const usu=e.target.closest('[data-user-unsuspend]');if(usu){try{await ownerAction('/api/owner/users/'+usu.dataset.userUnsuspend+'/unsuspend');location.reload()}catch(err){toast.error(err.message)}}
    const rs=e.target.closest('[data-user-reset]');if(rs){try{await ownerAction('/api/owner/users/'+rs.dataset.userReset+'/reset-sessions');toast.success('Session user direset.')}catch(err){toast.error(err.message)}}
    const du=e.target.closest('[data-user-delete]');if(du&&await window.JYYRModal.confirm('Anonymize account ini? Histori order/payment dipertahankan.')){try{await ownerAction('/api/owner/users/'+du.dataset.userDelete,{},'DELETE','User dianonymisasi.');location.reload()}catch(err){toast.error(err.message)}}
    const cr=e.target.closest('[data-user-role]');if(cr){const role=document.getElementById('user-role-select')?.value;if(role&&await window.JYYRModal.confirm('Ubah role user?')){try{await ownerAction('/api/owner/users/'+cr.dataset.userRole+'/change-role',{role});location.reload()}catch(err){toast.error(err.message)}}}
    const oi=e.target.closest('[data-owner-order-inspect]');if(oi){let d;try{d=JSON.parse(oi.dataset.ownerOrderInspect)}catch{return}open(`<div class="stack-form"><h2>Order ${esc(d.order_number||d.id)}</h2><div class="summary-row"><span>User</span><b>${esc(d.username||'—')}</b></div><div class="summary-row"><span>Email Penerima</span><b>${esc(d.recipient_email||'—')}</b></div><div class="summary-row"><span>WhatsApp</span><b>${esc(((d.recipient_dial_code||'')+(d.recipient_phone||''))||'—')}</b></div><div class="summary-row"><span>Total</span><b>${money(d.total)}</b></div><div class="summary-row"><span>Status</span><b>${esc(d.status)}</b></div><div class="summary-row"><span>Payment</span><b>${esc(d.payment_method||'—')}</b></div><p class="muted">Payment gateway tetap harus dikonfirmasi oleh webhook resmi. Owner hanya dapat menjalankan transisi fulfillment yang valid.</p><button class="button button-secondary button-block" type="button" data-modal-close>${window.JYYRIcon?.('circle-x','icon icon-circle-x')||''}Tutup</button></div>`)}
    const os=e.target.closest('[data-owner-order-status]');if(os){if(!(await window.JYYRModal.confirm(`Ubah status order ke ${os.dataset.status}?`)))return;try{await ownerAction('/api/owner/orders/'+os.dataset.ownerOrderStatus+'/status',{status:os.dataset.status},'POST','Status order diperbarui.');location.reload()}catch(err){toast.error(err.message)}}
    const rb=e.target.closest('[data-owner-refund-order]');if(rb){open(`<form data-refund-form class="stack-form"><h2>Refund Order</h2><input type="hidden" name="order_id" value="${esc(rb.dataset.ownerRefundOrder)}"><label class="field"><span>Alasan</span><textarea name="reason" minlength="5" required></textarea></label>${formButtons('Process Refund')}</form>`)}
  });

  if(location.pathname==='/owner/products' && new URLSearchParams(location.search).get('create')==='1') location.replace('/owner/products/create_produk');

  if(['/owner/products/create_produk','/owner/products/edit_produk'].includes(location.pathname)){
    setTimeout(()=>document.querySelector('[data-owner-product-editor-launch]')?.click(),0);
  }

  if(location.pathname==='/owner/products/content_produk' && window.__OWNER_PRODUCT_EDITOR){
    const product=window.__OWNER_PRODUCT_EDITOR;
    void openOwnerContentManager(
      product.id,
      product.name||'Produk',
      product.status||'DRAFT',
      product.hasThumbnail===true
    );
  }

  function initializeRegisterOtp(){
    document.querySelectorAll('[data-otp-fields]').forEach(group=>{
      const form=group.closest('form');
      const code=form?.querySelector('[data-otp-code]');
      const fallback=form?.querySelector('[data-otp-fallback]');

      if(!form||!code||!fallback)return;

      code.name='code';
      fallback.disabled=true;
      fallback.hidden=true;
      group.hidden=false;

      group.querySelectorAll('[data-otp-digit]').forEach(input=>{
        input.required=true;
      });
    });
  }

  initializeRegisterOtp();

  function syncRegisterOtp(group){
    const digits=Array.from(
      group.querySelectorAll('[data-otp-digit]')
    );

    const code=group
      .closest('form')
      ?.querySelector('[data-otp-code]');

    if(code){
      code.value=digits.map(input=>input.value).join('');
    }
  }

  function syncProviderVariantsVisibilityToggle(
    form,
    {applyToggle=false}={}
  ){
    if(!form)return;

    const toggle=form.querySelector(
      '[data-provider-variants-toggle-all]'
    );
    const note=form.querySelector(
      '[data-provider-variants-toggle-all-note]'
    );
    const variants=Array.from(
      form.querySelectorAll('[data-provider-variant]')
    );
    let allVisible=variants.length>0;
    let unpricedCount=0;

    variants.forEach(variant=>{
      const price=variant.querySelector(
        '[data-provider-variant-price]'
      );
      const visibility=variant.querySelector(
        '[data-provider-variant-visible]'
      );
      const hasPrice=Boolean(price?.value.trim());

      if(!hasPrice)unpricedCount++;

      if(applyToggle&&visibility){
        visibility.checked=toggle.checked&&hasPrice;
      }

      if(!hasPrice||visibility?.checked!==true){
        allVisible=false;
      }
    });

    if(!applyToggle&&toggle){
      toggle.checked=allVisible;
    }

    if(note){
      note.hidden=!(toggle?.checked&&unpricedCount>0);
      note.textContent=unpricedCount
        ? `${unpricedCount} varian belum memiliki harga jual, jadi belum bisa ditampilkan.`
        : '';
    }
  }

  function syncProviderVariantIconPreview(sourceInput){
    const variant=sourceInput.closest('[data-provider-variant]');
    const picker=sourceInput.closest('[data-jyyr-select]');
    if(!variant||!picker)return;

    const option=Array.from(
      picker.querySelectorAll('[data-jyyr-select-option]')
    ).find(item=>item.dataset.value===sourceInput.value);
    const iconUrl=
      option?.dataset.iconUrl||
      variant.dataset.providerOriginalIconUrl||
      '';
    const current=variant.querySelector('[data-current-thumbnail]');
    const preview=variant.querySelector('[data-thumbnail-preview]');
    const empty=variant.querySelector('[data-thumbnail-empty]');
    const image=current||preview;

    if(image){
      image.hidden=!iconUrl;

      if(iconUrl){
        image.src=iconUrl;
      }else{
        image.removeAttribute('src');
      }
    }

    if(empty){
      empty.hidden=Boolean(iconUrl);
    }
  }

  document.addEventListener('change',event=>{
    const iconSource=event.target.closest(
      '[data-provider-variant-icon-source]'
    );
    const toggle=event.target.closest(
      '[data-provider-variants-toggle-all]'
    );
    const visibility=event.target.closest(
      '[data-provider-variant-visible]'
    );

    if(iconSource){
      syncProviderVariantIconPreview(iconSource);
      return;
    }

    if(toggle){
      syncProviderVariantsVisibilityToggle(
        toggle.closest('[data-provider-product-form]'),
        {applyToggle:true}
      );
      return;
    }

    if(visibility){
      syncProviderVariantsVisibilityToggle(
        visibility.closest('[data-provider-product-form]')
      );
    }
  });

  document.addEventListener('input',e=>{
    const providerPrice=e.target.closest('[data-provider-variant-price]');

    if(providerPrice){
      const variant=providerPrice.closest('[data-provider-variant]');
      const margin=variant?.querySelector('[data-provider-margin]');
      const basePrice=Number(variant?.dataset.providerBasePrice||0);
      const value=providerPrice.value.trim();

      if(margin){
        margin.textContent=value===''?'—':money(Number(value)-basePrice);
      }

      const form=providerPrice.closest('[data-provider-product-form]');
      const toggle=form?.querySelector(
        '[data-provider-variants-toggle-all]'
      );

      if(toggle?.checked){
        syncProviderVariantsVisibilityToggle(
          form,
          {applyToggle:true}
        );
      }
    }

    const input=e.target.closest('[data-otp-digit]');
    if(!input)return;

    const group=input.closest('[data-otp-fields]');
    if(!group)return;

    const digits=Array.from(
      group.querySelectorAll('[data-otp-digit]')
    );

    const index=digits.indexOf(input);
    const value=input.value.replace(/\D/g,'');

    if(value.length>1){
      const start=value.length>=4?0:index;
      const values=value.slice(0,4-start);

      values.split('').forEach((digit,offset)=>{
        if(digits[start+offset]){
          digits[start+offset].value=digit;
        }
      });

      digits[Math.min(start+values.length,3)]?.focus();
    }else{
      input.value=value.slice(-1);

      if(input.value){
        digits[index+1]?.focus();
      }
    }

    syncRegisterOtp(group);
  });

  document.addEventListener('paste',e=>{
    const input=e.target.closest('[data-otp-digit]');
    if(!input)return;

    const group=input.closest('[data-otp-fields]');
    if(!group)return;

    const value=(e.clipboardData?.getData('text')||'')
      .replace(/\D/g,'')
      .slice(0,4);

    if(!value)return;

    e.preventDefault();

    const digits=Array.from(
      group.querySelectorAll('[data-otp-digit]')
    );

    value.split('').forEach((digit,index)=>{
      if(digits[index]){
        digits[index].value=digit;
      }
    });

    syncRegisterOtp(group);
    digits[Math.min(value.length,3)]?.focus();
  });

  document.addEventListener('keydown',e=>{
    const input=e.target.closest('[data-otp-digit]');
    if(!input)return;

    const group=input.closest('[data-otp-fields]');
    if(!group)return;

    const digits=Array.from(
      group.querySelectorAll('[data-otp-digit]')
    );

    const index=digits.indexOf(input);

    if(e.key==='Backspace'&&!input.value){
      e.preventDefault();
      digits[index-1]?.focus();
    }else if(e.key==='ArrowLeft'){
      e.preventDefault();
      digits[index-1]?.focus();
    }else if(e.key==='ArrowRight'){
      e.preventDefault();
      digits[index+1]?.focus();
    }
  });

  document.addEventListener('submit',async e=>{
    const auth=e.target.closest('[data-auth-form]');
    if(auth){
      e.preventDefault();

      if(auth.dataset.submitting==='1'){
        return;
      }

      const type=auth.dataset.authForm;

      if(type==='verify'){
        const code=Array.from(
          auth.querySelectorAll('[data-otp-digit]')
        ).map(input=>input.value).join('');

        const codeField=auth.querySelector('[data-otp-code]');
        if(codeField)codeField.value=code;

        if(!/^[0-9]{4}$/.test(code)){
          toast.error('Masukkan empat digit kode OTP.');
          return;
        }
      }

      const body=Object.fromEntries(new FormData(auth));
      const paths={
        login:'/api/auth/login',
        register:'/api/auth/register',
        forgot:'/api/auth/forgot-password',
        reset:'/api/auth/reset-password',
        verify:'/api/auth/verify-email',
        resend:'/api/auth/resend-email-otp'
      };
      const path=paths[type]||'/api/auth/reset-password';
      const btn=auth.querySelector('button[type="submit"],input[type="submit"]')||
        auth.querySelector('button');
      const originalButtonLabel=btn
        ?(btn.tagName==='INPUT'?btn.value:btn.textContent.trim())
        :'';

      auth.dataset.submitting='1';

      if(btn){
        btn.setAttribute('aria-busy','true');

        if(btn.tagName==='INPUT'){
          btn.value='Memproses…';
        }else{
          btn.textContent='Memproses…';
        }
      }

      try{
        const result=await api.request(path,{method:'POST',body});

        if(type==='login'){
          location.href=auth.dataset.next||'/dashboard';
        }else if(type==='register'){
          const panel=auth.closest('.auth-login-main');
          const verification=panel?.querySelector(
            '[data-register-verification]'
          );

          if(!panel||!verification){
            toast.error('Form verifikasi tidak tersedia. Muat ulang halaman.');
            return;
          }

          const email=String(body.email||'').trim();

          verification
            .querySelectorAll('[data-register-email]')
            .forEach(field=>{
              field.value=email;
            });

          const emailLabel=verification.querySelector(
            '[data-register-verification-email]'
          );

          if(emailLabel){
            emailLabel.textContent=email;
          }

          verification
            .querySelectorAll('[data-otp-digit]')
            .forEach(field=>{
              field.value='';
            });

          const codeField=verification.querySelector('[data-otp-code]');
          if(codeField)codeField.value='';

          auth.hidden=true;

          const google=panel.querySelector('[data-register-google]');
          const links=panel.querySelector('[data-register-links]');
          const note=panel.querySelector('[data-register-note]');

          if(google)google.hidden=true;
          if(links)links.hidden=true;
          if(note)note.hidden=true;

          verification.hidden=false;

          const heading=panel.querySelector('.auth-login-heading h2');
          const description=panel.querySelector('.auth-login-heading p');

          if(heading)heading.textContent='Verifikasi email';

          if(description){
            description.textContent=
              'Masukkan kode OTP 4 digit yang dikirim ke email Anda.';
          }

          const feedback=verification.querySelector(
            '[data-register-feedback]'
          );

          if(result?.emailSent===false){
            if(feedback){
              feedback.textContent=
                'Akun berhasil dibuat, tetapi OTP belum terkirim. Gunakan tombol Kirim ulang OTP.';
              feedback.hidden=false;
            }
          }else{
            if(feedback)feedback.hidden=true;
            toast.success('Kode OTP verifikasi telah dikirim ke email Anda.');
          }

          verification.querySelector('[data-otp-digit]')?.focus();
        }else if(type==='verify'){
          location.href='/dashboard';
        }else if(type==='resend'){
          toast.success(
            result?.message||
            'Jika email terdaftar dan belum diverifikasi, OTP akan dikirim.'
          );
        }else if(type==='reset'){
          location.href='/auth/login?success='+
            encodeURIComponent('Password berhasil diperbarui. Silakan masuk kembali.');
        }else if(type==='forgot'){
          auth.closest('dialog')?.close();
          auth.reset();
          toast.success(
            'Jika email terdaftar, instruksi reset password akan dikirim.'
          );
        }else{
          toast.success(result.message||'Request diterima.');
        }
      }catch(err){
        if(type==='login'&&err.code==='EMAIL_NOT_VERIFIED'){
          location.href='/auth/register?step=verify&email='+
            encodeURIComponent(body.email||'')+
            '&error='+encodeURIComponent(err.message);
        }else{
          toast.error(err.message);
        }
      }finally{
        auth.removeAttribute('data-submitting');

        if(btn){
          btn.removeAttribute('aria-busy');

          if(btn.tagName==='INPUT'){
            btn.value=originalButtonLabel;
          }else{
            btn.textContent=originalButtonLabel;
          }
        }
      }
    }
    const pf=e.target.closest('#profile-form');
    if(pf){
      e.preventDefault();

      if(pf.dataset.submitting==='1'){
        return;
      }

      pf.dataset.submitting='1';

      const btn=pf.querySelector('#profile-save, button[type="submit"]');
      const originalText=btn?.textContent||'Simpan perubahan';

      if(btn){
        btn.disabled=true;
        btn.setAttribute('aria-busy','true');
        btn.textContent='Menyimpan…';
      }

      try{
        const formData=new FormData(pf);

        const updated=await api.request(
          '/api/profile',
          {
            method:'PUT',
            body:Object.fromEntries(formData)
          }
        );

        const nextProfile=updated||{};

        if(window.JYYR){
          window.JYYR.user={
            ...(window.JYYR.user||{}),
            ...nextProfile
          };
        }

        const username=
          nextProfile.username||
          formData.get('username')||
          'Akun';

        const displayName=
          nextProfile.display_name||
          formData.get('display_name')||
          username;

        document
          .querySelectorAll('[data-profile-name]')
          .forEach(el=>{
            el.textContent=username;
          });

        document
          .querySelectorAll('[data-profile-avatar]')
          .forEach(el=>{
            el.textContent=
              String(displayName)
                .trim()
                .slice(0,1)
                .toUpperCase()||
              'U';
          });

        document
          .querySelectorAll('[data-profile-display]')
          .forEach(el=>{
            el.textContent=displayName;
          });

        document
          .querySelectorAll('[data-profile-username]')
          .forEach(el=>{
            el.textContent=username;
          });

        document
          .querySelectorAll('[data-profile-detail="username"]')
          .forEach(el=>{
            el.textContent=`@${username}`;
          });

        document
          .querySelectorAll('[data-profile-detail="display_name"]')
          .forEach(el=>{
            el.textContent=displayName;
          });

        document
          .querySelectorAll('[data-profile-detail="email"]')
          .forEach(el=>{
            el.textContent=
              nextProfile.email||
              document.querySelector(
                '#profile-form [type="email"]'
              )?.value||
              'Tidak tersedia';
          });

        document
          .querySelectorAll('[data-profile-detail="phone"]')
          .forEach(el=>{
            el.textContent=
              nextProfile.phone||
              formData.get('phone')||
              'Belum ditambahkan';
          });

        document
          .querySelectorAll('[data-profile-detail="bio"]')
          .forEach(el=>{
            el.textContent=
              nextProfile.bio||
              formData.get('bio')||
              'Belum ada bio.';
          });

        if(pf.closest('.modal')){
          window.JYYRModal.close();
        }else{
          pf
            .closest('.profile-edit-disclosure')
            ?.removeAttribute('open');
        }

        toast.success('Profil diperbarui.');
      }catch(err){
        toast.error(
          err.message||
          'Profil gagal diperbarui.'
        );
      }finally{
        if(btn){
          btn.disabled=false;
          btn.removeAttribute('aria-busy');
          btn.textContent=originalText;
        }

        delete pf.dataset.submitting;
      }
    }

    const reply=e.target.closest('[data-ticket-reply]');if(reply){e.preventDefault();const body=new FormData(reply).get('body');try{await api.request('/api/tickets/'+reply.dataset.ticketReply+'/messages',{method:'POST',body:{body}});location.reload()}catch(err){toast.error(err.message)}}
    const msg=e.target.closest('[data-message-form]');if(msg){e.preventDefault();const body=new FormData(msg).get('body');const btn=msg.querySelector('button');btn.disabled=true;try{await api.request('/api/messages',{method:'POST',body:{body}});toast.success('Pesan terkirim.');location.reload()}catch(err){toast.error(err.message)}finally{btn.disabled=false}}
    const maint=e.target.closest('[data-owner-maintenance]');if(maint){e.preventDefault();const fd=new FormData(maint);const body={enabled:fd.get('enabled')==='on',title:fd.get('title'),message:fd.get('message'),scheduled_start:fd.get('scheduled_start')||null,scheduled_end:fd.get('scheduled_end')||null,allow_owner_access:fd.get('allow_owner_access')==='on'};try{await api.request('/api/owner/maintenance',{method:'PUT',body});toast.success('Maintenance setting tersimpan.')}catch(err){toast.error(err.message)}}
    const form=e.target.closest('[data-deposit-submit]');if(form){e.preventDefault()}

    const providerCategory=e.target.closest('[data-provider-category-form]');
    if(providerCategory){
      e.preventDefault();

      const fd=Object.fromEntries(new FormData(providerCategory));

      const payload={
        catalogType:fd.catalogType==='sprintpedia'?'sprintpedia':undefined,
        name:String(fd.name||'').trim(),
        iconKey:String(fd.iconKey||'').trim()||null,
        sortOrder:Number(fd.sortOrder),
        isActive:fd.isActive==='on',
        platformKey:String(fd.platformKey||'')
      };

      try{
        await ownerAction(
          '/api/owner/provider-products/categories/'+encodeURIComponent(fd.categoryKey),
          payload,
          'PUT',
          'Kategori provider diperbarui.'
        );
        location.reload();
      }catch(err){
        toast.error(err.message);
      }
    }

    const category=e.target.closest('[data-owner-category-form], [data-owner-category-edit]');if(category){e.preventDefault();const fd=Object.fromEntries(new FormData(category));fd.is_active=fd.is_active==='on';const categoryPayload={name:fd.name,is_active:fd.is_active,subcategory:String(fd.subcategory||'').trim(),icon_key:String(fd.icon_key||'').trim()||null,subcategory_icon_key:String(fd.subcategory_icon_key||'').trim()||null};const categorySlug=String(fd.slug||'').trim();if(categorySlug)categoryPayload.slug=categorySlug;try{const id=fd.id;if(id)await ownerAction('/api/owner/categories/'+id,categoryPayload,'PUT','Kategori diperbarui.');else await ownerAction('/api/owner/categories',categoryPayload,'POST','Kategori dibuat.');location.reload()}catch(err){if(err.code==='CATEGORY_ALREADY_EXISTS')toast.error(err.message,{title:'Category Sudah Dimiliki'});else toast.error(err.message)}}

    const providerForm=e.target.closest('[data-provider-product-form]');
    if(providerForm){
      e.preventDefault();

      if(providerForm.dataset.submitting==='1')return;
      providerForm.dataset.submitting='1';

      const button=providerForm.querySelector('button[type="submit"]');
      if(button)button.disabled=true;

      const productId=providerForm.dataset.productId;
      const type=providerForm.dataset.providerType;
      const endpoint='/api/owner/provider-products/'+
        encodeURIComponent(type)+'/'+encodeURIComponent(productId);

      const variants=Array.from(
        providerForm.querySelectorAll('[data-provider-variant]')
      ).map(variant=>{
        const item={
          variantId:variant.dataset.variantId,
          displayName:variant.querySelector('[data-provider-variant-name]')?.value.trim()||null,
          sortOrder:Number(variant.querySelector('[data-provider-variant-sort]')?.value||0),
          isVisible:variant.querySelector('[data-provider-variant-visible]')?.checked===true,
          iconSourceVariantId:variant.querySelector('[data-provider-variant-icon-source]')?.value||null
        };
        const marginInput=variant.querySelector('[data-provider-variant-margin]');
        if(marginInput)item.marginPerOrder=Number(marginInput.value||0);
        return item;
      });

      const payload={
        categoryKey:providerForm.querySelector('[name="categoryKey"]')?.value,
        displayName:providerForm.querySelector('[name="displayName"]')?.value.trim(),
        sortOrder:Number(providerForm.querySelector('[name="sortOrder"]')?.value||0),
        isVisible:providerForm.querySelector('[name="isVisible"]')?.checked===true,
        variants
      };

      let configurationSaved=false;

      try{
        await ownerAction(
          endpoint,
          payload,
          'PUT',
          null
        );

        configurationSaved=true;

        const coverInput=providerForm.querySelector('[data-provider-cover-file]');
        const coverFile=coverInput?.files?.[0];

        if(coverFile){
          await uploadOwnerFile(productId,coverFile,{
            contentType:'THUMBNAIL',
            endpointBase:endpoint,
            progressEl:providerForm.querySelector('[data-provider-cover-progress]'),
            statusEl:providerForm.querySelector('[data-provider-cover-status]')
          });
        }

        for(const variant of providerForm.querySelectorAll('[data-provider-variant]')){
          const iconInput=variant.querySelector('[data-provider-variant-icon-file]');
          const iconFile=iconInput?.files?.[0];

          if(!iconFile)continue;

          await uploadOwnerFile(productId,iconFile,{
            contentType:'VARIANT_ICON',
            endpointBase:endpoint,
            meta:{variantId:variant.dataset.variantId},
            progressEl:variant.querySelector('[data-provider-variant-progress]'),
            statusEl:variant.querySelector('[data-provider-variant-status]')
          });
        }

        toast.success('Perubahan produk provider berhasil disimpan.');
        location.reload();
      }catch(err){
        toast.error(
          configurationSaved
            ?`Konfigurasi produk tersimpan, tetapi upload media gagal: ${err.message}`
            :err.message
        );
      }finally{
        delete providerForm.dataset.submitting;
        if(button)button.disabled=false;
      }
    }

    const pfm=e.target.closest('[data-owner-product-form]');
    if(pfm){
      e.preventDefault();

      if(pfm.querySelector('[data-product-variant-draft]')){
        toast.error('Simpan atau batalkan varian yang sedang diedit terlebih dahulu.');
        return;
      }

      const formData=new FormData(pfm);
      const thumbnail=formData.get('thumbnail');
      const fd=Object.fromEntries(formData);

      delete fd.thumbnail;
      delete fd.variant_icon;
      delete fd.status;

      fd.status='DRAFT';
      fd.pricing_mode=String(fd.pricing_mode||'FIXED').toUpperCase();
      let variants=[];
      let variantIconUploads=[];

      if(fd.pricing_mode==='VARIANT'){
        try{
          variants=readProductVariants(pfm);
          variantIconUploads=collectProductVariantIconUploads(pfm);
        }catch(err){
          toast.error(err.message);
          return;
        }

        fd.price=Math.min(...variants.map(v=>v.price));
        fd.stock=variants.reduce((n,v)=>n+v.stock,0);
      }

      fd.price=Number(fd.price);
      fd.stock=Number(fd.stock);
      if(!fd.category_id)fd.category_id=null;

      const btn=pfm.querySelector('button[type="submit"]');
      if(btn)btn.disabled=true;

      let thumbnailReady=false;

      try{
        const created=await ownerAction(
          '/api/owner/products',
          fd,
          'POST',
          'Produk DRAFT dibuat.'
        );
        const savedVariants=await ownerAction(
          '/api/owner/products/'+created.id+'/variants',
          {variants:fd.pricing_mode==='VARIANT'?variants:[]},
          'PUT',
          'Variasi produk disimpan.'
        );

        if(fd.pricing_mode==='VARIANT'){
          await uploadProductVariantIcons(
            created.id,
            variantIconUploads,
            savedVariants?.variants||[]
          );
        }

        if(thumbnail instanceof File && thumbnail.size){
          const progress=pfm.querySelector('[data-thumbnail-progress]');
          const status=pfm.querySelector('[data-thumbnail-status]');

          await uploadOwnerFile(
            created.id,
            thumbnail,
            {
              contentType:'THUMBNAIL',
              progressEl:progress,
              statusEl:status
            }
          );

          thumbnailReady=true;
        }

        if(location.pathname==='/owner/products/create_produk'){
          location.href='/owner/products/content_produk?id='+encodeURIComponent(created.id);
          return;
        }

        window.JYYRModal.close();

        await openOwnerContentManager(
          created.id,
          created.name||fd.name,
          'DRAFT',
          thumbnailReady
        );
      }catch(err){
        toast.error(err.message);
      }finally{
        if(btn)btn.disabled=false;
      }
    }

    const pem=e.target.closest('[data-owner-product-edit]');if(pem){e.preventDefault();if(pem.querySelector('[data-product-variant-draft]')){toast.error('Simpan atau batalkan varian yang sedang diedit terlebih dahulu.');return;}const formData=new FormData(pem);const thumbnail=formData.get('thumbnail');const fd=Object.fromEntries(formData);const id=fd.id;delete fd.id;delete fd.thumbnail;delete fd.variant_icon;fd.pricing_mode=String(fd.pricing_mode||'FIXED').toUpperCase();let variants=[];const variantIconUploads=fd.pricing_mode==='VARIANT'?collectProductVariantIconUploads(pem):[];if(fd.pricing_mode==='VARIANT'){try{variants=readProductVariants(pem)}catch(err){toast.error(err.message);return}fd.price=Math.min(...variants.map(v=>v.price));fd.stock=variants.reduce((n,v)=>n+v.stock,0)}fd.price=Number(fd.price);fd.stock=Number(fd.stock);try{await ownerAction('/api/owner/products/'+id,fd,'PUT','Produk diperbarui.');const savedVariants=await ownerAction('/api/owner/products/'+id+'/variants',{variants:fd.pricing_mode==='VARIANT'?variants:[]},'PUT','Variasi produk disimpan.');if(fd.pricing_mode==='VARIANT')await uploadProductVariantIcons(id,variantIconUploads,savedVariants?.variants||[]);if(thumbnail instanceof File && thumbnail.size){const progress=pem.querySelector('[data-thumbnail-progress]'),status=pem.querySelector('[data-thumbnail-status]');await uploadOwnerFile(id,thumbnail,{contentType:'THUMBNAIL',progressEl:progress,statusEl:status});toast.success('Thumbnail berhasil diperbarui.')}if(location.pathname==='/owner/products/edit_produk'){location.href='/owner/products';return;}window.JYYRModal.close();location.reload()}catch(err){toast.error(err.message)}}
    const cfm=e.target.closest('[data-owner-content-form]');
    if(cfm){
      e.preventDefault();

      if(cfm.dataset.submitting==='1'){
        return;
      }

      const fd=new FormData(cfm);
      const type=String(
        fd.get('type')||'FILE'
      ).toUpperCase();

      const editingContentId=String(
        cfm.dataset.ownerContentId||''
      ).trim();
      const isEditing=Boolean(editingContentId);

      const id=
        fd.get('product_id') ||
        cfm.dataset.productId;

      const file=fd.get('file');

      const title=String(
        fd.get('title')||''
      ).trim();

      const description=String(
        fd.get('description')||''
      ).trim();

      const textContent=String(
        fd.get('text_content')||''
      ).trim();

      const url=String(
        fd.get('url')||''
      ).trim();

      const access=String(
        fd.get('access_type')||'PURCHASED'
      ).toUpperCase();
      const variantId=String(fd.get('variant_id')||'').trim()||null;

      if(variantId&&access!=='PURCHASED'){
        toast.error(
          'Konten khusus varian harus menggunakan akses Hanya pembeli.'
        );
        return;
      }

      if(!title){
        toast.error(
          'Judul content wajib diisi.'
        );
        return;
      }

      if(
        !isEditing &&
        ['FILE','IMAGE','VIDEO','AUDIO'].includes(type) &&
        !(file instanceof File && file.size)
      ){
        toast.error(
          'Pilih file terlebih dahulu.'
        );
        return;
      }

      if(
        type==='TEXT' &&
        !textContent
      ){
        toast.error(
          'Isi teks wajib diisi.'
        );
        return;
      }

      if(
        type==='LINK' &&
        !url
      ){
        toast.error(
          'Link content wajib diisi.'
        );
        return;
      }

      if(type==='LINK'){
        try{
          new URL(url);
        }catch{
          toast.error(
            'URL tidak valid.'
          );
          return;
        }
      }

      cfm.dataset.submitting='1';

      const btn=
        cfm.querySelector(
          'button[type="submit"]'
        );

      const originalText=
        btn?.textContent ||
        'Simpan Content';

      if(btn){
        btn.disabled=true;
        btn.setAttribute(
          'aria-busy',
          'true'
        );
        btn.textContent=isEditing
          ? 'Menyimpan…'
          : ['FILE','IMAGE','VIDEO','AUDIO'].includes(type)
            ? 'Mengunggah…'
            : 'Menyimpan…';
      }

      try{
        if(
          file instanceof File &&
          file.size &&
          ['FILE','IMAGE','VIDEO','AUDIO'].includes(type)
        ){
          const progress=
            cfm.querySelector(
              '[data-upload-progress]'
            );

          const status=
            cfm.querySelector(
              '[data-upload-status]'
            );

          await uploadOwnerFile(
            id,
            file,
            {
              contentType:type,
              progressEl:progress,
              statusEl:status,
              meta:{
                title,
                description,
                accessType:access,
                variantId,
                isPreview:
                  access==='PREVIEW',
                sortOrder:0
              }
            }
          );

          toast.success(
            'Content berhasil diupload.'
          );
        }else{
          await ownerAction(
            '/api/owner/products/' +
            encodeURIComponent(id) +
            '/content' +
            (isEditing?'/'+encodeURIComponent(editingContentId):''),
            {
              product_id:id,
              type,
              title,
              description,
              text_content:
                type==='TEXT'
                  ? textContent
                  : undefined,
              url:
                type==='LINK'
                  ? url
                  : undefined,
              is_preview:
                access==='PREVIEW',
              access_type:access,
              variant_id:variantId,
              sort_order:Number(fd.get('sort_order')??0)
            },
            isEditing?'PUT':'POST',
            isEditing?'Content berhasil diperbarui.':'Content berhasil ditambahkan.'
          );
        }

        await openOwnerContentManager(
          id,
          cfm.dataset.productName ||
            'Produk',
          cfm.dataset.productStatus ||
            'DRAFT',
          cfm.dataset.productHasThumbnail==='1'
        );
      }catch(err){
        toast.error(
          err.message ||
          'Operasi gagal.'
        );
      }finally{
        if(btn){
          btn.disabled=false;
          btn.removeAttribute(
            'aria-busy'
          );
          btn.textContent=
            originalText;
        }

        delete cfm.dataset.submitting;
      }
    }

    const sem=e.target.closest('[data-owner-service-form], [data-owner-service-edit]');if(sem){e.preventDefault();const fd=Object.fromEntries(new FormData(sem));fd.price=Number(fd.price||0);fd.sort_order=Number(fd.sort_order||0);fd.is_active=fd.is_active==='on';try{fd.requirements=fd.requirements?JSON.parse(fd.requirements):{};}catch{toast.error('Requirements harus JSON valid.');return}const id=fd.id;delete fd.id;if(id)await ownerAction('/api/owner/services/'+id,fd,'PUT','Service diperbarui.');else await ownerAction('/api/owner/services',fd,'POST','Service dibuat.');location.reload()}
    const ff=e.target.closest('[data-owner-faq-form], [data-owner-faq-edit]');if(ff){e.preventDefault();const fd=Object.fromEntries(new FormData(ff));fd.is_published=fd.is_published==='on';const id=fd.id;delete fd.id;try{if(id)await ownerAction('/api/owner/faq/'+id,fd,'PUT','FAQ diperbarui.');else await ownerAction('/api/owner/faq',fd,'POST','FAQ dibuat.');location.reload()}catch(err){toast.error(err.message)}}
    const fi=e.target.closest('[data-owner-info-form], [data-owner-info-edit]');if(fi){e.preventDefault();const fd=Object.fromEntries(new FormData(fi));fd.is_published=fd.is_published==='on';const id=fd.id;delete fd.id;try{if(id)await ownerAction('/api/owner/information/'+id,fd,'PUT','Information diperbarui.');else await ownerAction('/api/owner/information',fd,'POST','Information dibuat.');location.reload()}catch(err){toast.error(err.message)}}
    const sf=e.target.closest('[data-service-order-form]');if(sf){e.preventDefault();const fd=Object.fromEntries(new FormData(sf));const serviceId=fd.serviceId;delete fd.serviceId;fd.quantity=Number(fd.quantity||1);try{const r=await api.request('/api/service-orders',{method:'POST',body:{serviceId,requestData:fd}});toast.success('Service berhasil dipesan.');location.href='/orders/'+r.order.id}catch(err){toast.error(err.message)}}
    const nt=e.target.closest('[data-owner-notification-create]');if(nt){e.preventDefault();const fd=Object.fromEntries(new FormData(nt));if(!fd.user_id)fd.user_id=null;try{await ownerAction('/api/owner/notifications',fd,'POST','Notification dibuat.');location.reload()}catch(err){toast.error(err.message)}}
    const tf=e.target.closest('[data-owner-ticket-form]');
    if(tf){
      e.preventDefault();

      const fd=Object.fromEntries(new FormData(tf));
      const initialStatus=String(
        tf.dataset.initialStatus||fd.status||''
      ).toUpperCase();
      const nextStatus=String(fd.status||'').toUpperCase();
      const body=String(fd.body||'').trim();
      const hasReply=body.length>0;
      const statusChanged=Boolean(
        nextStatus&&nextStatus!==initialStatus
      );
      const updateStatus=
        statusChanged&&!(hasReply&&nextStatus==='REPLIED');

      if(!hasReply&&!statusChanged){
        toast.error('Tulis balasan atau pilih status yang berbeda.');
        return;
      }

      try{
        if(hasReply){
          await ownerAction(
            '/api/owner/tickets/'+fd.id+'/reply',
            {body},
            'POST',
            'Balasan dikirim.'
          );
        }

        if(updateStatus){
          await ownerAction(
            '/api/owner/tickets/'+fd.id+'/status',
            {status:nextStatus},
            'POST',
            'Status tiket diperbarui.'
          );
        }

        location.reload();
      }catch(err){
        toast.error(err.message);
      }
    }

    const rf=e.target.closest('[data-refund-form]');if(rf){e.preventDefault();const fd=Object.fromEntries(new FormData(rf));try{await ownerAction('/api/owner/refunds/'+fd.order_id,{reason:fd.reason},'POST','Refund diproses.');location.reload()}catch(err){toast.error(err.message)}}
    const omf=e.target.closest('[data-owner-message-form]');
    if(omf){
      e.preventDefault();

      const fd=Object.fromEntries(new FormData(omf));

      try{
        const sent=await ownerAction(
          '/api/owner/messages/'+fd.user_id+'/reply',
          {body:fd.body},
          'POST',
          'Pesan dikirim.'
        );

        if(
          omf.dataset.ownerMessageDetail==='1' &&
          sent?.id
        ){
          location.href=
            '/owner/messages/'+
            encodeURIComponent(sent.id);
        }else{
          location.reload();
        }
      }catch(err){
        toast.error(err.message);
      }
    }
  });

  async function search(){
    const q=document.getElementById('search-query')?.value?.trim();
    const root=document.getElementById('search-results');

    if(!root)return;

    if(!q){
      root.innerHTML='';
      root.removeAttribute('aria-busy');
      return;
    }

    const skeletonSections=[
      {kind:'product',count:4},
      {kind:'category',count:3},
      {kind:'service',count:2}
    ];
    root.setAttribute('aria-busy','true');
    root.innerHTML=`
      <div class="search-loading" role="status" aria-live="polite" aria-label="Memuat hasil untuk “${esc(q)}”">
        <div class="search-skeleton" aria-hidden="true">
          ${skeletonSections.map(({kind,count})=>`
            <section class="search-skeleton-section">
              <span class="jyyr-skeleton search-skeleton-bone search-skeleton-heading"></span>
              <div class="search-skeleton-grid search-skeleton-grid--${kind}">
                ${Array.from({length:count},()=>`
                  <div class="search-skeleton-card search-skeleton-card--${kind}">
                    <span class="jyyr-skeleton search-skeleton-bone search-skeleton-title"></span>
                    <span class="jyyr-skeleton search-skeleton-bone search-skeleton-detail"></span>
                    <span class="jyyr-skeleton search-skeleton-bone search-skeleton-value"></span>
                  </div>
                `).join('')}
              </div>
            </section>
          `).join('')}
        </div>
      </div>
    `;

    try{
      const r=await api.request(
        '/api/search?q='+encodeURIComponent(q)
      );

      const products=r.products||[];
      const categories=r.categories||[];
      const services=r.services||[];

      const productMarkup=products.length
        ? `<div class="product-grid">${products.map(p=>`
            <a class="list-card" href="/product/${encodeURIComponent(p.slug)}">
              <div>
                <strong>${esc(p.name)}</strong>
                <span><span class="category-name-with-icon">${window.JYYRIcon(p.category_icon_key||'category-management','icon category-inline-icon')}<span>${esc(p.category_name||'Produk')}</span></span></span>
              </div>
              <b>${money(p.price)}</b>
            </a>
          `).join('')}</div>`
        : `<div class="empty-state">
            <h3>Produk tidak ditemukan</h3>
            <p>Coba kata kunci lain.</p>
          </div>`;

      const categoryMarkup=categories.length
        ? `<div class="search-chip-grid">${categories.map(c=>`
            <a class="category-card" href="/store?category=${encodeURIComponent(c.slug)}">
              <span class="category-card__content">
                <strong class="category-card__name"><span class="category-name-with-icon">${window.JYYRIcon(c.icon_key||'category-management','icon category-inline-icon')}<span>${esc(c.name)}</span></span></strong>
                <small class="category-card__description">
                  ${esc(c.description||'Lihat produk')}
                </small>
              </span>
              <span class="category-card__arrow" aria-hidden="true">→</span>
            </a>
          `).join('')}</div>`
        : `<div class="empty-state compact">
            <p>Tidak ada kategori yang cocok.</p>
          </div>`;

      const serviceMarkup=services.length
        ? `<div class="service-grid">${services.map(s=>`
            <article class="service-card">
              <div>
                <div class="eyebrow">${esc(s.category||'Layanan')}</div>
                <h3>${esc(s.name)}</h3>
                <p>${esc(s.description||'Layanan Jyyr Store.')}</p>
              </div>
              <div class="service-footer">
                <strong>${money(s.price)}</strong>
                <button
                  class="button button-primary button-small"
                  type="button"
                  data-service-order="${esc(s.id)}"
                  data-service-name="${esc(s.name)}"
                  data-service-price="${esc(s.price)}"
                >Pesan</button>
              </div>
            </article>
          `).join('')}</div>`
        : `<div class="empty-state compact">
            <p>Tidak ada layanan yang cocok.</p>
          </div>`;

      await window.JYYRLoading.replace(root,`
        <div class="search-section">
          <div class="section-header">
            <div>
              <h2>Produk</h2>
            </div>
          </div>
          ${productMarkup}
        </div>

        <div class="search-section">
          <div class="section-header">
            <div>
              <h2>Kategori</h2>
            </div>
          </div>
          ${categoryMarkup}
        </div>

        <div class="search-section">
          <div class="section-header">
            <div>
              <h2>Layanan</h2>
            </div>
          </div>
          ${serviceMarkup}
        </div>
      `);
    }catch(err){
      await window.JYYRLoading.replace(root,`
        <div class="empty-state">
          <h3>Pencarian gagal</h3>
          <p>${esc(err.message||'Terjadi kesalahan saat mencari.')}</p>
          <button
            class="button button-secondary button-small"
            type="button"
            data-search-retry
          >Coba lagi</button>
        </div>
      `);
    }
  }

  document.querySelector('.filter-bar[action="/search"]')?.addEventListener('submit',e=>{e.preventDefault();history.pushState({},'', '/search?q='+encodeURIComponent(document.getElementById('search-query').value.trim()));search()}); if(location.pathname==='/search')search();
  document.addEventListener('click',async e=>{
    const checkoutLink=e.target.closest('[data-cart-checkout]');
    if(!checkoutLink)return;

    e.preventDefault();

    const form=document.querySelector('[data-recipient-contact-form]');

    if(!form){
      location.href=checkoutLink.href;
      return;
    }

    if(!form.reportValidity())return;

    try{
      await saveRecipientContact(form);
      toast.success('Kontak penerima berhasil disimpan.');
      location.href=checkoutLink.href;
    }catch(err){
      toast.error(err.message);
    }
  });

  let activeRecipientCountryField=null;

  document.addEventListener('click',e=>{
    const trigger=e.target.closest(
      '[data-recipient-country-trigger]'
    );

    if(trigger){
      e.preventDefault();

      const field=trigger.closest(
        '[data-recipient-country-field], .recipient-country-field'
      );

      const template=field?.querySelector(
        'template[data-recipient-country-options]'
      );

      if(!field||!template||!window.JYYRModal?.open)return;

      activeRecipientCountryField=field;

      window.JYYRModal.open(`
        <div class="recipient-country-modal">
          <div class="eyebrow">Kontak Penerima</div>
          <h2>Pilih negara</h2>
          <p class="muted small">
            Pilih negara untuk menentukan kode WhatsApp.
          </p>

          <label class="recipient-country-search">
            <input
              type="search"
              data-recipient-country-search
              placeholder="Cari Negara"
              autocomplete="off"
              spellcheck="false"
            >
          </label>

          <div
            class="recipient-country-options"
            role="listbox"
            aria-label="Daftar negara"
          >
            ${template.innerHTML}
          </div>

          <p
            class="recipient-country-empty muted small"
            data-recipient-country-empty
            hidden
          >
            Negara tidak ditemukan.
          </p>
        </div>
      `);

      const search=document.querySelector(
        '#modal-root [data-recipient-country-search]'
      );

      const options=[
        ...document.querySelectorAll(
          '#modal-root [data-recipient-country-option]'
        )
      ];

      const empty=document.querySelector(
        '#modal-root [data-recipient-country-empty]'
      );

      const filterCountries=()=>{
        const query=String(search?.value||'')
          .trim()
          .toLowerCase();

        let visible=0;

        options.forEach(item=>{
          const name=String(
            item.dataset.countryName||''
          ).toLowerCase();

          const code=String(
            item.dataset.countryCode||''
          ).toLowerCase();

          const dial=String(
            item.dataset.dialCode||''
          ).toLowerCase();

          const matched=
            !query ||
            name.includes(query) ||
            code.includes(query) ||
            dial.includes(query);

          item.hidden=!matched;

          if(matched)visible++;
        });

        if(empty){
          empty.hidden=visible!==0;
        }
      };

      search?.addEventListener(
        'input',
        filterCountries
      );

      return;
    }

    const option=e.target.closest(
      '[data-recipient-country-option]'
    );

    if(!option||!activeRecipientCountryField)return;

    e.preventDefault();

    const field=activeRecipientCountryField;
    const country=field.querySelector(
      '[data-recipient-country]'
    );
    const label=field.querySelector(
      '[data-recipient-country-label]'
    );
    const dial=document.querySelector(
      '[data-recipient-dial-code] strong'
    );

    const code=option.dataset.countryCode||'ID';
    const dialCode=option.dataset.dialCode||'+62';
    const name=option.dataset.countryName||'Indonesia';
    const flag=option.dataset.countryFlag||'';

    if(country){
      country.value=code;
      country.dispatchEvent(
        new Event('input',{bubbles:true})
      );
      country.dispatchEvent(
        new Event('change',{bubbles:true})
      );
    }

    if(label){
      label.textContent=
        `${name}${flag ? ` ${flag}` : ''}`;
    }

    if(dial){
      dial.textContent=dialCode;
    }

    field
      .querySelectorAll('[data-recipient-country-option]')
      .forEach(item=>{
        const selected=
          item.dataset.countryCode===code;

        item.classList.toggle('is-active',selected);
        item.setAttribute(
          'aria-selected',
          selected?'true':'false'
        );
      });

    window.JYYRModal.close();
    activeRecipientCountryField=null;
  });

  document.addEventListener('input',e=>{
    const phone=e.target.closest(
      '[data-recipient-contact-form] input[name="phone"]'
    );

    if(phone){
      phone.value=phone.value.replace(/\D/g,'').slice(0,14);
    }
  });

  document.addEventListener('submit',async e=>{
    const form=e.target.closest('[data-recipient-contact-form]');
    if(!form)return;

    e.preventDefault();

    try{
      await saveRecipientContact(form);
      toast.success('Kontak penerima berhasil disimpan.');
    }catch(err){
      toast.error(err.message);
    }
  });




  /* JYYR PRODUCT REVIEWS */

  function syncProductReviewRating(form){
    const value=Number(
      form.querySelector(
        '[data-review-rating-value]'
      )?.value || 0
    );

    form.querySelectorAll(
      '[data-review-rating]'
    ).forEach(button=>{
      const rating=Number(
        button.dataset.reviewRating||0
      );

      button.classList.toggle(
        'is-selected',
        rating<=value
      );

      button.setAttribute(
        'aria-pressed',
        rating===value ? 'true' : 'false'
      );
    });
  }

  document.addEventListener(
    'click',
    event=>{
      const button=event.target.closest(
        '[data-review-rating]'
      );

      if(!button)return;

      const form=button.closest(
        '[data-product-review-form],[data-payment-review-prompt-form]'
      );

      if(!form)return;

      const value=form.querySelector(
        '[data-review-rating-value]'
      );

      if(!value)return;

      value.value=String(
        Number(button.dataset.reviewRating||0)
      );

      syncProductReviewRating(form);
    }
  );

  document.querySelectorAll(
    '[data-product-review-form]'
  ).forEach(syncProductReviewRating);

  document.addEventListener(
    'submit',
    async event=>{
      const form=event.target.closest(
        '[data-product-review-form]'
      );

      if(!form)return;

      event.preventDefault();

      const rating=Number(
        form.querySelector(
          '[data-review-rating-value]'
        )?.value || 0
      );

      const comment=(
        String(
          form.querySelector(
            'textarea[name="comment"]'
          )?.value || ''
        ).trim() ||
        'Tidak Ada Komentar Untuk Pesanan Ini'
      );

      const productId=String(
        form.dataset.productId||''
      );
      const reviewEndpoint=String(
        form.dataset.reviewEndpoint||''
      );

      const submit=form.querySelector(
        'button[type="submit"]'
      );

      if(!rating||rating<1||rating>5){
        toast.error(
          'Pilih rating bintang 1 sampai 5.'
        );
        return;
      }

      if(!productId&&!reviewEndpoint)return;

      if(submit){
        submit.disabled=true;
        submit.setAttribute(
          'aria-busy',
          'true'
        );
      }

      try{
        await api.request(
          reviewEndpoint||(
            '/api/products/' +
            encodeURIComponent(productId) +
            '/review'
          ),
          {
            method:'POST',
            body:{
              rating,
              comment
            }
          }
        );

        toast.success(
          'Ulasan berhasil disimpan.'
        );

        window.location.reload();
      }catch(err){
        toast.error(err.message);
      }finally{
        if(submit){
          submit.disabled=false;
          submit.removeAttribute(
            'aria-busy'
          );
        }
      }
    }
  );


  /* JYYR POST-PAYMENT REVIEW PROMPT */

  function paymentReviewDismissKey(orderId){
    return 'jyyr:payment-review-dismissed:'+String(orderId||'');
  }

  function paymentReviewDismissed(orderId){
    try{
      return sessionStorage.getItem(
        paymentReviewDismissKey(orderId)
      )==='1';
    }catch{
      return false;
    }
  }

  function dismissPaymentReview(orderId){
    try{
      sessionStorage.setItem(
        paymentReviewDismissKey(orderId),
        '1'
      );
    }catch{ /* Intentionally ignore this recoverable error. */ }
  }

  function cleanPaymentReviewQuery(){
    try{
      const url=new URL(window.location.href);

      url.searchParams.delete('review');
      url.searchParams.delete('reviewOrder');

      window.history.replaceState(
        {},
        document.title,
        url.pathname+
        (url.search?url.search:'')+
        (url.hash||'')
      );
    }catch{ /* Intentionally ignore this recoverable error. */ }
  }

  async function getPaidOrderForReview(
    orderId,
    maxAttempts=18
  ){
    const successfulStatuses=new Set([
      'PAID',
      'PROCESSING',
      'COMPLETED'
    ]);

    const failedStatuses=new Set([
      'FAILED',
      'EXPIRED',
      'CANCELLED',
      'REFUNDED'
    ]);

    for(let attempt=0;attempt<maxAttempts;attempt++){
      try{
        const order=await api.request(
          '/api/orders/'+
          encodeURIComponent(orderId)
        );

        const status=
          String(order?.status||'')
            .toUpperCase();

        if(order?.dwigital){
          if(
            failedStatuses.has(status)||
            order.dwigital.supplier_refunded
          ){
            return null;
          }

          if(successfulStatuses.has(status)){
            return order;
          }
        }else if(successfulStatuses.has(status)){
          return order;
        }

        if(failedStatuses.has(status)){
          return null;
        }
      }catch{ /* Intentionally ignore this recoverable error. */ }

      await new Promise(resolve=>{
        setTimeout(
          resolve,
          Math.min(
            2000+(attempt*250),
            5000
          )
        );
      });
    }

    return null;
  }

  function openPaymentReviewPrompt(order){
    if(!order?.id)return;

    if(paymentReviewDismissed(order.id)){
      cleanPaymentReviewQuery();
      return;
    }

    const dwigital=order.dwigital;
    const items=dwigital
      ? (
          dwigital.has_review||
          dwigital.supplier_refunded||
          !dwigital.provider_type||
          !dwigital.provider_product_id||
          !['PAID','PROCESSING','COMPLETED'].includes(
            String(order.status||'').toUpperCase()
          )
        )
        ? []
        : [{
            product_id:'',
            product_name:dwigital.product_name,
            variant_id:dwigital.variant_id,
            variant_label:dwigital.variant_name,
            unit_price:dwigital.retail_price,
            quantity:1,
            review_image_url:dwigital.review_image_url||null,
            review_endpoint:
              '/api/provider-products/'+
              encodeURIComponent(dwigital.provider_type)+'/'+
              encodeURIComponent(dwigital.provider_product_id)+
              '/review'
          }]
      : (
          Array.isArray(order.items)
            ? order.items
            : []
        ).filter(item=>item?.product_id && !item.has_review);

    if(!items.length){
      cleanPaymentReviewQuery();
      return;
    }

    const item=items[0];
    const orderTimestamp=[
      order.created_at,
      order.paid_at
    ].find(value=>(
      value &&
      Number.isFinite(new Date(value).getTime())
    ));
    const orderDate=orderTimestamp
      ? new Date(orderTimestamp)
      : null;
    const orderDateLabel=orderDate
      ? new Intl.DateTimeFormat('id-ID',{
          day:'2-digit',
          month:'short',
          year:'numeric',
          timeZone:'Asia/Jakarta'
        }).format(orderDate)
      : 'Tanggal tidak tersedia';
    const orderTimeLabel=orderDate
      ? new Intl.DateTimeFormat('en-GB',{
          hour:'2-digit',
          minute:'2-digit',
          hourCycle:'h23',
          timeZone:'Asia/Jakarta'
        }).format(orderDate)+' WIB'
      : 'Waktu tidak tersedia';

    window.JYYRModal.open(`
      <form
        class="stack-form payment-review-prompt"
        data-payment-review-prompt-form
        data-order-id="${esc(order.id)}"
        data-review-endpoint="${esc(item.review_endpoint||'')}"
      >
        <h2>Pembelian berhasil ✓</h2>

        <p class="muted">
          Beri rating untuk membantu pembeli lain mengetahui pengalaman kamu.
        </p>

        <div
          class="product-review-rating-picker"
          role="radiogroup"
          aria-label="Rating pembelian 1 sampai 5"
        >
          ${[1,2,3,4,5].map(star=>`
            <button
              type="button"
              class="product-review-star-button"
              data-review-rating="${star}"
              aria-label="Beri rating ${star} dari 5"
              aria-pressed="false"
            >★</button>
          `).join('')}
        </div>

        <div class="list-card payment-review-order-summary">
          <div class="payment-review-summary-main">
            <div class="payment-review-summary-image">
              ${item.review_image_url ? `
                <img
                  src="${esc(item.review_image_url)}"
                  alt=""
                  loading="lazy"
                  data-image-fallback
                >
                <span
                  class="payment-review-summary-image-fallback"
                  hidden
                >${window.JYYRIcon?.('image')||''}</span>
              ` : `
                <span class="payment-review-summary-image-fallback">
                  ${window.JYYRIcon?.('image')||''}
                </span>
              `}
            </div>
            <div class="payment-review-order-product">
              <div class="payment-review-product-title">
                <strong>${esc(item.variant_id ? (item.variant_label||'Varian produk') : (item.product_name||'Produk'))}</strong>
              </div>
              <div class="payment-review-product-price-row">
                <strong class="payment-review-product-price">
                  ${money(item.unit_price||0)}
                </strong>
                <span class="payment-review-order-quantity">${Number(item.quantity||1)} ×</span>
              </div>
            </div>
          </div>
          <div class="payment-review-order-date">
            <strong>${esc(orderDateLabel)}</strong>
            <small>${esc(orderTimeLabel)}</small>
          </div>
        </div>

        <input
          type="hidden"
          name="productId"
          value="${esc(item.product_id)}"
        >

        <input
          type="hidden"
          name="rating"
          value=""
          data-review-rating-value
        >

        <label class="field">
          <textarea
            aria-label="Komentar opsional"
            name="comment"
            rows="4"
            maxlength="100"
            placeholder="Ceritakan pengalaman setelah membeli produk ini..."
          ></textarea>
        </label>

        <div class="inline-actions">
          <button
            class="button button-secondary"
            type="button"
            data-payment-review-skip
            data-modal-close
          >
            Nanti saja
          </button>

          <button
            class="button button-primary"
            type="submit"
          >
            Beri Rating
          </button>
        </div>
      </form>
    `, 'payment-review-modal');
    syncProductReviewRating(
      document.querySelector(
        '[data-payment-review-prompt-form]'
      )
    );
  }

  document.addEventListener(
    'click',
    event=>{
      const modal=document.querySelector(
        '.modal.payment-review-modal'
      );
      if(!modal)return;

      const backdrop=document.querySelector(
        '#modal-root [data-modal-backdrop]'
      );
      const skip=event.target.closest(
        '[data-payment-review-skip]'
      );
      const closeButton=event.target.closest(
        '.modal.payment-review-modal [data-modal-close]'
      );

      if(!skip&&!closeButton&&event.target!==backdrop)return;

      const form=modal.querySelector(
        '[data-payment-review-prompt-form]'
      );
      const orderId=form?.dataset.orderId||'';

      if(orderId){
        dismissPaymentReview(orderId);
      }

      cleanPaymentReviewQuery();
    },
    true
  );

  window.addEventListener(
    'keydown',
    event=>{
      if(event.key!=='Escape')return;

      const modal=document.querySelector(
        '.modal.payment-review-modal'
      );
      if(!modal)return;

      const form=modal.querySelector(
        '[data-payment-review-prompt-form]'
      );
      const orderId=form?.dataset.orderId||'';

      if(orderId){
        dismissPaymentReview(orderId);
      }

      cleanPaymentReviewQuery();
    },
    true
  );

  document.addEventListener(
    'submit',
    async event=>{
      const form=event.target.closest(
        '[data-payment-review-prompt-form]'
      );

      if(!form)return;

      event.preventDefault();

      const orderId=
        String(form.dataset.orderId||'');

      const productId=
        String(
          form.querySelector(
            'input[name="productId"]'
          )?.value||''
        );
      const reviewEndpoint=
        String(form.dataset.reviewEndpoint||'');

      const rating=Number(
        form.querySelector(
          '[data-review-rating-value]'
        )?.value||0
      );

      const comment=(
        String(
          form.querySelector(
            'textarea[name="comment"]'
          )?.value || ''
        ).trim() ||
        'Tidak Ada Komentar Untuk Pesanan Ini'
      );

      const submit=form.querySelector(
        'button[type="submit"]'
      );

      if((!productId&&!reviewEndpoint)||!orderId){
        toast.error(
          'Data ulasan tidak lengkap.'
        );
        return;
      }

      if(!rating||rating<1||rating>5){
        toast.error(
          'Pilih rating bintang 1 sampai 5.'
        );
        return;
      }

      if(submit){
        submit.disabled=true;
        submit.setAttribute(
          'aria-busy',
          'true'
        );
      }

      try{
        await api.request(
          reviewEndpoint||(
            '/api/products/'+
            encodeURIComponent(productId)+
            '/review'
          ),
          {
            method:'POST',
            body:{
              rating,
              comment
            }
          }
        );

        dismissPaymentReview(orderId);
        cleanPaymentReviewQuery();

        window.JYYRModal.close();

        toast.success(
          'Rating dan komentar berhasil disimpan.'
        );
      }catch(err){
        toast.error(err.message);
      }finally{
        if(submit){
          submit.disabled=false;
          submit.removeAttribute(
            'aria-busy'
          );
        }
      }
    }
  );

  async function initPostPaymentReviewPrompt(){
    const orderDetailRoot=
      document.querySelector(
        '[data-payment-review-order-detail]'
      );

    const ordersRoot=
      document.querySelector(
        '[data-payment-review-orders]'
      );

    const orderId=
      orderDetailRoot?.dataset
        .paymentReviewOrderDetail ||
      ordersRoot?.dataset
        .paymentReviewOrders ||
      '';

    if(!orderId)return;

    if(paymentReviewDismissed(orderId)){
      cleanPaymentReviewQuery();
      return;
    }

    const order=
      await getPaidOrderForReview(
        orderId
      );

    if(!order){
      cleanPaymentReviewQuery();
      return;
    }

    openPaymentReviewPrompt(order);
  }

  /* shared-card-textarea-auto-resize */
  const resizeStandardCardTextarea=textarea=>{
    if(!(textarea instanceof HTMLTextAreaElement))return;

    if(!textarea.matches(
      '.field textarea,.product-review-write textarea'
    ))return;

    const styles=window.getComputedStyle(textarea);
    const fontSize=parseFloat(styles.fontSize)||13;
    const parsedLineHeight=parseFloat(styles.lineHeight);
    const lineHeight=
      Number.isFinite(parsedLineHeight)&&parsedLineHeight>0
        ? parsedLineHeight
        : fontSize*1.4;

    const paddingTop=parseFloat(styles.paddingTop)||0;
    const paddingBottom=parseFloat(styles.paddingBottom)||0;
    const borderTop=parseFloat(styles.borderTopWidth)||0;
    const borderBottom=parseFloat(styles.borderBottomWidth)||0;
    const verticalSpace=
      paddingTop+paddingBottom+borderTop+borderBottom;
    const oneLineHeight=lineHeight+verticalSpace;
    const maxHeight=lineHeight*3+verticalSpace;
    const borderHeight=borderTop+borderBottom;

    textarea.style.boxSizing='border-box';
    textarea.style.resize='none';
    textarea.style.minHeight=`${oneLineHeight}px`;
    textarea.style.maxHeight=`${maxHeight}px`;
    textarea.style.height=`${oneLineHeight}px`;

    const contentHeight=textarea.scrollHeight+borderHeight;
    const boundedHeight=Math.min(
      Math.max(contentHeight,oneLineHeight),
      maxHeight
    );

    textarea.style.height=`${boundedHeight}px`;
    textarea.style.overflowY=
      contentHeight>maxHeight?'auto':'hidden';
  };

  const resizeStandardCardTextareas=root=>{
    if(root instanceof HTMLTextAreaElement){
      resizeStandardCardTextarea(root);
      return;
    }

    if(typeof root.querySelectorAll!=='function')return;

    root.querySelectorAll('textarea').forEach(
      resizeStandardCardTextarea
    );
  };

  resizeStandardCardTextareas(document);

  document.addEventListener('input',event=>{
    if(event.target instanceof HTMLTextAreaElement){
      resizeStandardCardTextarea(event.target);
    }
  });

  window.addEventListener('resize',()=>{
    resizeStandardCardTextareas(document);
  });

  if(typeof MutationObserver==='function'){
    const textareaObserver=new MutationObserver(records=>{
      records.forEach(record=>{
        record.addedNodes.forEach(node=>{
          if(node instanceof Element){
            resizeStandardCardTextareas(node);
          }
        });
      });
    });

    textareaObserver.observe(
      document.body||document.documentElement,
      {childList:true,subtree:true}
    );
  }

  initPostPaymentReviewPrompt();

  /* JYYR RECIPIENT COUNTRY SEARCH FIX */
  document.addEventListener('input',e=>{
    const search=e.target.closest(
      '[data-recipient-country-search]'
    );

    if(!search)return;

    const query=String(search.value||'')
      .trim()
      .toLowerCase();

    const options=[
      ...document.querySelectorAll(
        '#modal-root [data-recipient-country-option]'
      )
    ];

    const empty=document.querySelector(
      '#modal-root [data-recipient-country-empty]'
    );

    let visible=0;

    options.forEach(option=>{
      const name=String(
        option.dataset.countryName||''
      ).toLowerCase();

      const code=String(
        option.dataset.countryCode||''
      ).toLowerCase();

      const dial=String(
        option.dataset.dialCode||''
      ).toLowerCase();

      const matched=
        !query ||
        name.includes(query) ||
        code.includes(query) ||
        dial.includes(query);

      option.hidden=!matched;

      if(matched)visible++;
    });

    if(empty){
      empty.hidden=visible!==0;
    }
  });


function swapProductDetailImage(image,nextUrl){
  if(!image)return;

  const swapId=Number(image.dataset.productImageSwap||0)+1;
  image.dataset.productImageSwap=String(swapId);

  const url=String(nextUrl||'');

  if(!url){
    image.removeAttribute('src');
    return;
  }

  const currentUrl=image.currentSrc||image.src;

  if(!currentUrl||image.hidden||currentUrl===url){
    image.src=url;
    return;
  }

  const preload=new Image();
  preload.decoding='async';

  let settled=false;

  const complete=decoded=>{
    if(settled)return;
    settled=true;

    if(
      !image.isConnected||
      !image.parentElement||
      Number(image.dataset.productImageSwap)!==swapId
    )return;

    if(
      !decoded||
      image.hidden||
      typeof image.animate!=='function'||
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    ){
      image.src=url;
      return;
    }

    const previousUrl=image.currentSrc||image.src;

    if(!previousUrl||previousUrl===url){
      image.src=url;
      return;
    }

    image.parentElement
      .querySelectorAll(':scope > .product-image-transition-previous')
      .forEach(previous=>previous.remove());

    const previous=image.cloneNode(false);

    previous.classList.add('product-image-transition-previous');

    for(const attribute of [
      'id',
      'data-image-fallback',
      'data-product-variant-selected-icon',
      'data-product-variant-default-src',
      'data-product-image-swap',
      'srcset',
      'sizes'
    ]){
      previous.removeAttribute(attribute);
    }

    previous.alt='';
    previous.setAttribute('aria-hidden','true');
    previous.src=previousUrl;

    image.parentElement.insertBefore(
      previous,
      image.nextSibling
    );

    image.src=url;

    const timing={
      duration:280,
      easing:'cubic-bezier(.22,1,.36,1)'
    };

    const fade=previous.animate(
      [
        {opacity:1,transform:'scale(1)'},
        {opacity:0,transform:'scale(1.025)'}
      ],
      timing
    );

    fade.addEventListener(
      'finish',
      ()=>previous.remove(),
      {once:true}
    );

    fade.addEventListener(
      'cancel',
      ()=>previous.remove(),
      {once:true}
    );

    image.animate(
      [
        {transform:'scale(.985)'},
        {transform:'scale(1)'}
      ],
      timing
    );
  };

  preload.onload=()=>complete(true);
  preload.onerror=()=>complete(false);
  preload.src=url;

  if(typeof preload.decode==='function'){
    preload.decode()
      .then(()=>complete(true))
      .catch(()=>complete(false));
  }
}

function productVariantOptions(){
  const picker=document.querySelector('[data-product-variant-picker]');

  return [
    ...(picker?.querySelectorAll('[data-jyyr-select-option]')||[])
  ].filter(option=>!option.disabled);
}

function syncProductVariantNavigation(){
  const options=productVariantOptions();
  const select=document.querySelector('[data-product-variant-select]');

  const currentIndex=options.findIndex(
    option=>String(option.dataset.value||'')===String(select?.value||'')
  );

  document.querySelectorAll('[data-product-variant-nav]').forEach(nav=>{
    const label=nav.querySelector('[data-product-variant-nav-label]');
    const previous=nav.querySelector('[data-product-variant-prev]');
    const next=nav.querySelector('[data-product-variant-next]');

    if(label){
      label.textContent=currentIndex>=0
        ?`[ ${String(options[currentIndex].dataset.label||'Pilih varian')} ]`
        :'Pilih varian';
    }

    if(previous){
      previous.disabled=!options.length||
        (currentIndex>=0&&currentIndex===0);
    }

    if(next){
      next.disabled=!options.length||
        (currentIndex>=0&&currentIndex===options.length-1);
    }
  });
}

function moveProductVariant(direction){
  const options=productVariantOptions();
  const select=document.querySelector('[data-product-variant-select]');

  if(!select||!options.length)return false;

  const currentIndex=options.findIndex(
    option=>String(option.dataset.value||'')===String(select.value||'')
  );

  const step=direction<0?-1:1;

  const targetIndex=currentIndex<0
    ?(step>0?0:options.length-1)
    :Math.max(
      0,
      Math.min(options.length-1,currentIndex+step)
    );

  if(targetIndex===currentIndex)return false;

  const targetOption=options[targetIndex];
  if(!targetOption)return false;

  targetOption.click();
  return true;
}

function closeProductImageModal(direction){
  const root=document.getElementById('modal-root');
  const dialog=root?.querySelector('.modal.product-image-modal');
  const backdrop=root?.querySelector('[data-modal-backdrop]');

  if(!dialog||dialog.dataset.productImageClosing==='1')return;

  dialog.dataset.productImageClosing='1';

  if(
    window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches||
    typeof dialog.animate!=='function'
  ){
    window.JYYRModal?.close();
    return;
  }

  const distance=Math.max(
    window.innerHeight||0,
    dialog.getBoundingClientRect().height
  )+24;

  const animation=dialog.animate(
    [
      {transform:'translate3d(0,0,0)'},
      {transform:`translate3d(0,${direction*distance}px,0)`}
    ],
    {
      duration:280,
      easing:'cubic-bezier(.22,1,.36,1)',
      fill:'forwards'
    }
  );

  if(backdrop&&typeof backdrop.animate==='function'){
    backdrop.animate(
      [
        {opacity:1},
        {opacity:0}
      ],
      {
        duration:240,
        easing:'ease-out',
        fill:'forwards'
      }
    );
  }

  animation.addEventListener(
    'finish',
    ()=>window.JYYRModal?.close(),
    {once:true}
  );
}

/* PRODUCT DETAIL PURCHASE SHEET HANDLE */
const productPurchaseSheet=document.querySelector(
  '[data-product-purchase-sheet]'
);

if(productPurchaseSheet){
  const handle=productPurchaseSheet.querySelector(
    '[data-product-purchase-sheet-handle]'
  );

  if(handle){
    let gesture=null;
    let suppressClick=false;

    const syncHandleState=()=>{
      handle.setAttribute(
        'aria-label',
        productPurchaseSheet.open
          ?'Tutup panel aksi pembelian'
          :'Buka panel aksi pembelian'
      );
      handle.setAttribute(
        'aria-expanded',
        String(productPurchaseSheet.open)
      );
    };

    syncHandleState();
    productPurchaseSheet.addEventListener('toggle',syncHandleState);

    handle.addEventListener('pointerdown',event=>{
      if(!event.isPrimary)return;

      gesture={
        pointerId:event.pointerId,
        startX:event.clientX,
        startY:event.clientY
      };

      if(typeof handle.setPointerCapture==='function'){
        try{
          handle.setPointerCapture(event.pointerId);
        }catch{
          // Pointer capture tidak wajib untuk gesture.
        }
      }
    });

    handle.addEventListener('pointerup',event=>{
      if(!gesture||gesture.pointerId!==event.pointerId)return;

      const deltaX=event.clientX-gesture.startX;
      const deltaY=event.clientY-gesture.startY;
      gesture=null;

      if(
        Math.abs(deltaY)<36 ||
        Math.abs(deltaY)<Math.abs(deltaX)*1.2
      )return;

      productPurchaseSheet.open=deltaY<0;
      suppressClick=true;

      window.setTimeout(()=>{
        suppressClick=false;
      },0);
    });

    handle.addEventListener('pointercancel',event=>{
      if(gesture?.pointerId===event.pointerId){
        gesture=null;
      }
    });

    handle.addEventListener('click',event=>{
      if(!suppressClick)return;

      suppressClick=false;
      event.preventDefault();
      event.stopPropagation();
    });
  }
}

/* PRODUCT DETAIL IMAGE VARIANT SWIPE */
let productImageSwipe=null;
let suppressProductImageSwipeClick=false;

document.addEventListener('pointerdown',event=>{
  if(!event.isPrimary || event.pointerType==='mouse')return;

  const surface=event.target instanceof Element
    ? event.target.closest('.detail-image-frame, .product-image-modal-content')
    : null;

  if(!surface)return;

  suppressProductImageSwipeClick=false;

  const image=surface.querySelector(
    '.detail-image[data-product-variant-selected-icon], img'
  );

  if(!image || image.hidden || !image.complete || image.naturalWidth<1)return;

  productImageSwipe={
    pointerId:event.pointerId,
    surface,
    startX:event.clientX,
    startY:event.clientY
  };
});

document.addEventListener('pointerup',event=>{
  const gesture=productImageSwipe;

  if(!gesture || gesture.pointerId!==event.pointerId)return;

  productImageSwipe=null;

  const deltaX=event.clientX-gesture.startX;
  const deltaY=event.clientY-gesture.startY;

  if(
    gesture.surface.matches('.product-image-modal-content') &&
    Math.abs(deltaY)>=72 &&
    Math.abs(deltaY)>Math.abs(deltaX)*1.2
  ){
    closeProductImageModal(deltaY<0?-1:1);
    suppressProductImageSwipeClick=true;
    return;
  }

  if(
    Math.abs(deltaX)<48 ||
    Math.abs(deltaX)<Math.abs(deltaY)*1.25
  )return;

  const direction=deltaX<0?1:-1;
  const changed=moveProductVariant(direction);

  if(changed){
    suppressProductImageSwipeClick=true;

    window.setTimeout(()=>{
      suppressProductImageSwipeClick=false;
    },0);
  }
});

document.addEventListener('pointercancel',event=>{
  if(productImageSwipe?.pointerId===event.pointerId){
    productImageSwipe=null;
  }
});

/* PRODUCT DETAIL IMAGE VIEWER */
document.addEventListener('click',event=>{
  if(suppressProductImageSwipeClick){
    suppressProductImageSwipeClick=false;
    event.preventDefault();
    event.stopPropagation();
    return;
  }

  const variantButton=event.target instanceof Element
    ? event.target.closest('[data-product-variant-prev], [data-product-variant-next]')
    : null;

  if(variantButton){
    event.preventDefault();
    moveProductVariant(
      variantButton.matches('[data-product-variant-next]')?1:-1
    );
    return;
  }

  const trigger=event.target instanceof Element
    ? event.target.closest('[data-product-image-open]')
    : null;

  if(!trigger || trigger.hidden)return;

  const image=trigger
    .closest('.detail-image-frame')
    ?.querySelector('.detail-image[data-product-variant-selected-icon]');

  if(!image || image.hidden || !image.complete || image.naturalWidth<1)return;

  const src=image.currentSrc||image.src;
  if(!src)return;

  window.JYYRModal?.open(
    `<div class="product-image-modal-content" tabindex="0"><img src="${esc(src)}" alt="${esc(image.alt||'Gambar produk')}"></div>`,
    'product-image-modal'
  );

  const modalContent=document.querySelector('.product-image-modal-content');
  const variantNav=trigger
    .closest('.detail-image-frame')
    ?.querySelector('[data-product-variant-nav]');

  if(modalContent&&variantNav){
    modalContent.appendChild(variantNav.cloneNode(true));
    syncProductVariantNavigation();
  }
});


})();


/* JYYR MESSAGES SEARCH */
document.addEventListener('input',(event)=>{
  const input=event.target.closest('[data-message-search]');
  if(!input)return;

  const query=String(input.value||'').trim().toLowerCase();
  const rows=[...document.querySelectorAll('[data-message-row]')];
  const empty=document.querySelector('[data-message-search-empty]');

  let visible=0;

  rows.forEach(row=>{
    const text=String(
      row.dataset.messageSearchText || ''
    ).toLowerCase();

    const match=!query || text.includes(query);

    row.hidden=!match;

    if(match)visible++;
  });

  if(empty){
    empty.hidden=visible>0;
  }
});


/* JYYR DEPOSIT AMOUNT FORMATTING */
document.addEventListener('input', event => {
  const input = event.target instanceof Element
    ? event.target.closest('#deposit-custom')
    : null;

  if (!input) return;

  const current = input.value;
  const caret = input.selectionStart ?? current.length;
  const digitsBeforeCaret =
    current.slice(0, caret).replace(/\D/g, '').length;
  const digits = current.replace(/\D/g, '');
  const formatted = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  if (current === formatted) return;

  input.value = formatted;

  let nextCaret = 0;
  let counted = 0;

  while (nextCaret < formatted.length && counted < digitsBeforeCaret) {
    if (/\d/.test(formatted[nextCaret])) counted++;
    nextCaret++;
  }

  input.setSelectionRange(nextCaret, nextCaret);
});



/* PRODUCT DETAIL SHARE */
document.addEventListener('click', async event => {
  const button = event.target instanceof Element
    ? event.target.closest('[data-product-share]')
    : null;

  if (!button || button.disabled) return;

  event.preventDefault();

  const url = window.location.href;
  const title = button.getAttribute('data-share-title') || document.title;
  const shareData = {
    title,
    text: `Lihat ${title} di Jyyr Store.`,
    url
  };

  try {
    if (typeof navigator.share === 'function') {
      await navigator.share(shareData);
      return;
    }

    if (typeof navigator.clipboard?.writeText !== 'function') {
      throw new Error('Share and clipboard are unavailable');
    }

    await navigator.clipboard.writeText(url);
    window.JYYRToast?.success('Tautan produk berhasil disalin.');
  } catch (error) {
    if (error?.name === 'AbortError') return;
    window.JYYRToast?.error('Gagal membagikan produk. Silakan coba lagi.');
  }
});

/* Owner Sprintpedia deposit */
(()=>{
  const root=document.querySelector('[data-sprintpedia-deposit]');
  if(!root)return;
  const form=root.querySelector('[data-sprintpedia-deposit-form]');
  const message=root.querySelector('[data-sprintpedia-deposit-message]');
  const result=root.querySelector('[data-sprintpedia-deposit-result]');
  const submit=form?.querySelector('[data-sprintpedia-deposit-submit]');
  const methodSelect=form?.elements.method;
  const methodTrigger=form?.querySelector('[data-jyyr-select-trigger]');
  const methodMenu=form?.querySelector('[data-jyyr-select-menu]');
  const amountInput=form?.elements.amount;
  const phoneField=form?.querySelector('[data-sprintpedia-phone-field]');
  const phoneInput=form?.elements.phoneNumber;
  const limits=root.querySelector('[data-sprintpedia-deposit-limits]');
  const history=root.parentElement?.querySelector('[data-sprintpedia-deposit-history]');
  const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[char]));
  const money=value=>window.JYYR?.formatIDR?.(value)||`Rp ${Number(value||0).toLocaleString('id-ID')}`;
  const providerBalanceMoney=value=>`Rp${Number(value||0).toLocaleString('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
  const formatDeadline=value=>{
    const date=new Date(value);
    return Number.isNaN(date.getTime())?'—':`${date.toLocaleString('id-ID',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Jakarta'})} WIB`;
  };
  const scheduleDepositExpiry=card=>{
    if(card?.querySelector('[data-sprintpedia-history-status]')?.textContent.trim()!=='PENDING')return;
    const expiresAt=Date.parse(card?.dataset.sprintpediaExpiresAt||'');
    if(!Number.isFinite(expiresAt))return;
    window.setTimeout(()=>window.location.reload(),Math.max(0,expiresAt-Date.now())+250);
  };
  history?.querySelectorAll('[data-sprintpedia-expires-at]').forEach(scheduleDepositExpiry);
  const balanceDisplay=root.parentElement?.querySelector('[data-sprintpedia-live-balance]');
  const balanceChecked=root.parentElement?.querySelector('[data-sprintpedia-balance-checked]');
  const balanceCountdown=root.parentElement?.querySelector('[data-sprintpedia-balance-countdown]');
  const balanceRefreshButton=root.parentElement?.querySelector('[data-sprintpedia-balance-refresh]');
  const balanceCacheKey='jyyr-sprintpedia-live-balance';
  let balanceRefreshSeconds=300;
  let balanceRefreshBusy=false;
  const updateBalanceChecked=timestamp=>{
    const checkedAt=new Date(timestamp);
    if(balanceChecked&&Number.isFinite(checkedAt.getTime())){
      balanceChecked.textContent=checkedAt.toLocaleString('id-ID',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZone:'Asia/Jakarta'});
    }
  };
  const readBalanceCache=()=>{
    try{
      const cached=JSON.parse(sessionStorage.getItem(balanceCacheKey)||'null');
      if(Number.isFinite(Number(cached?.balance))&&Number(cached.balance)>=0&&Number.isFinite(Number(cached?.checkedAt)))return cached;
    }catch{
      return null;
    }
    return null;
  };
  const saveBalanceCache=(balance,checkedAt)=>{
    try{sessionStorage.setItem(balanceCacheKey,JSON.stringify({balance,checkedAt}));}catch{
      // The countdown still works when browser storage is unavailable.
    }
  };
  const renderBalanceCountdown=()=>{
    if(!balanceCountdown)return;
    const minutes=Math.floor(balanceRefreshSeconds/60);
    const seconds=balanceRefreshSeconds%60;
    balanceCountdown.textContent=`${minutes}.${String(seconds).padStart(2,'0')}`;
  };
  const refreshProviderBalance=async(manual=false)=>{
    if(balanceRefreshBusy)return;
    balanceRefreshBusy=true;
    let refreshSucceeded=false;
    if(balanceRefreshButton)balanceRefreshButton.disabled=true;
    try{
      const data=await window.JYYRApi.request('/api/owner/sprintpedia/balance');
      const balance=Number(data?.balance);
      if(!Number.isFinite(balance)||balance<0)throw new Error('Saldo provider tidak valid.');
      if(balanceDisplay)balanceDisplay.textContent=providerBalanceMoney(balance);
      const checkedAt=Date.parse(data?.refreshedAt)||Date.now();
      updateBalanceChecked(checkedAt);
      saveBalanceCache(balance,checkedAt);
      refreshSucceeded=true;
    }catch(error){
      if(manual)window.JYYRToast?.error(error.message||'Saldo provider gagal diperbarui.');
    }finally{
      balanceRefreshBusy=false;
      if(balanceRefreshButton)balanceRefreshButton.disabled=false;
      balanceRefreshSeconds=refreshSucceeded?300:30;
      renderBalanceCountdown();
    }
  };
  const cachedBalance=readBalanceCache();
  if(cachedBalance){
    if(balanceDisplay)balanceDisplay.textContent=providerBalanceMoney(cachedBalance.balance);
    updateBalanceChecked(Number(cachedBalance.checkedAt));
    balanceRefreshSeconds=Math.min(300,Math.max(0,300-Math.floor((Date.now()-Number(cachedBalance.checkedAt))/1000)));
  }
  renderBalanceCountdown();
  balanceRefreshButton?.addEventListener('click',()=>refreshProviderBalance(true));
  window.setInterval(()=>{
    if(balanceRefreshBusy)return;
    balanceRefreshSeconds-=1;
    if(balanceRefreshSeconds<=0){
      balanceRefreshSeconds=0;
      renderBalanceCountdown();
      refreshProviderBalance(false);
      return;
    }
    renderBalanceCountdown();
  },1000);
  if(!cachedBalance||balanceRefreshSeconds===0)refreshProviderBalance(false);
  const addHistoryEntry=entry=>{
    const list=history?.querySelector('[data-sprintpedia-deposit-history-list]');
    if(!list||!entry)return;
    const date=new Date(entry.created_at);
    const time=Number.isNaN(date.getTime())?'—':date.toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'medium',timeZone:'Asia/Jakarta'});
    const expiresAt=new Date(date.getTime()+60*60*1000).toISOString();
    const actions=`<div class="sprintpedia-deposit-history-actions"><button class="button button-secondary button-small sprintpedia-cancel-button" type="button" data-sprintpedia-deposit-cancel="${esc(entry.id)}">Batalkan</button>${entry.invoice_url?`<a class="button button-secondary button-small sprintpedia-invoice-button" href="${esc(entry.invoice_url)}" target="_blank" rel="noopener noreferrer" data-sprintpedia-invoice>Buka Invoice</a>`:'<button class="button button-secondary button-small" type="button" disabled data-sprintpedia-invoice title="Invoice tidak disertakan API Sprintpedia">Invoice tidak tersedia</button>'}</div>`;
    const card=document.createElement('article');
    card.className='dwigital-deposit-card sprintpedia-deposit-history-card';
    card.dataset.sprintpediaHistoryEntry=entry.id;
    card.dataset.sprintpediaExpiresAt=expiresAt;
    card.innerHTML=`<div class="dwigital-deposit-heading"><div class="sprintpedia-deposit-history-title"><strong>ID Provider #${esc(entry.provider_deposit_id)}</strong><small>${esc(entry.payment_method)}</small></div><span data-sprintpedia-history-status class="dwigital-status dwigital-status-${esc(String(entry.transaction_status||'PENDING').toLowerCase())}">${esc(entry.transaction_status||'PENDING')}</span></div><small class="sprintpedia-deposit-expiry">Batas Pembayaran: ${esc(formatDeadline(expiresAt))}</small><dl><div class="sprintpedia-deposit-history-metric"><dt>Jumlah</dt><dd>${esc(money(entry.amount))}</dd></div><div class="sprintpedia-deposit-history-metric"><dt>Saldo Didapat</dt><dd>${esc(providerBalanceMoney(entry.credited_balance))}</dd></div><div class="sprintpedia-deposit-history-metric"><dt>Tanggal/Waktu</dt><dd>${esc(time)}</dd></div></dl>${actions}`;
    list.prepend(card);
    scheduleDepositExpiry(card);
    const empty=history.querySelector('[data-sprintpedia-deposit-history-empty]');
    if(empty)empty.hidden=true;
    const count=history.querySelector('[data-sprintpedia-deposit-history-count]');
    if(count){const parsed=Number.parseInt(count.textContent,10)||0;count.textContent=`${parsed+1} transaksi`;}
  };
  history?.addEventListener('click',async event=>{
    const button=event.target.closest('[data-sprintpedia-deposit-cancel]');
    if(!button)return;
    const depositId=button.dataset.sprintpediaDepositCancel;
    button.disabled=true;
    try{
      const result=await window.JYYRApi.request(`/api/owner/sprintpedia/deposits/${encodeURIComponent(depositId)}/cancel`,{method:'POST',body:{}});
      const card=button.closest('[data-sprintpedia-history-entry]');
      const status=card?.querySelector('[data-sprintpedia-history-status]');
      const nextStatus=result?.status||'CANCELED';
      if(status){status.textContent=nextStatus;status.className=`dwigital-status dwigital-status-${nextStatus.toLowerCase()}`;}
      card?.querySelector('[data-sprintpedia-invoice]')?.remove();
      button.remove();
    }catch(error){
      button.disabled=false;
      window.JYYRToast?.error(error.message||'Deposit tidak dapat dibatalkan.');
    }
  });
  const methodCategory=name=>{
    const normalized=String(name||'').toUpperCase();
    if(/CRYPTO|CRYPTOMUS/.test(normalized))return 'Cryptocurrency';
    if(/QRIS/.test(normalized))return 'QRIS';
    if(/\bOVO\b|\bDANA\b|E-WALLET|EWALLET/.test(normalized))return 'E-Wallet';
    if(/VIRTUAL ACCOUNT|\bVA\b|MUAMALAT|OCBC|\bBSI\b|DANAMON|PERMATA|MANDIRI|\bBNI\b|\bCIMB\b|\bBRI\b/.test(normalized)||(/BCA/.test(normalized)&&/VIRTUAL|\bVA\b/.test(normalized)))return 'Virtual Account';
    return 'Bank';
  };
  const methodBonus=(name,category)=>{
    const normalized=String(name||'').toUpperCase();
    if(category==='Bank'&&normalized.includes('BCA'))return '10–20%';
    if(category==='Cryptocurrency')return '5–8%';
    return '10–10%';
  };
  const loadMethods=async()=>{
    try{
      const methods=await window.JYYRApi.request('/api/owner/sprintpedia/deposit-methods');
      if(!Array.isArray(methods)||!methods.length)throw new Error('Metode deposit Sprintpedia belum tersedia.');
      const grouped=new Map();
      methods.forEach(item=>{
        const category=methodCategory(item.name);
        if(!grouped.has(category))grouped.set(category,[]);
        grouped.get(category).push(item);
      });
      const categoryOrder=['Bank','Cryptocurrency','E-Wallet','QRIS','Virtual Account'];
      methodMenu.innerHTML=categoryOrder.filter(category=>grouped.has(category)).map(category=>{
        const options=grouped.get(category).map(item=>{
          const recommended=category==='Bank'&&String(item.name).toUpperCase().includes('BCA');
          const label=`${item.name}${recommended?' [RECOMMENDED]':''}`;
          const bonus=methodBonus(item.name,category);
          return `<button class="jyyr-select-option sprintpedia-deposit-method-option" type="button" role="option" data-jyyr-select-option data-value="${esc(item.method)}" data-label="${esc(label)}" data-category="${category}" data-min="${Number(item.min)}" data-max="${Number(item.max)}"><span class="sprintpedia-deposit-method-name">${esc(item.name)}${recommended?' <b>[RECOMMENDED]</b>':''}</span><small>Bonus ${bonus}</small></button>`;
        }).join('');
        return `<div class="sprintpedia-deposit-method-group" role="group" aria-label="${category}"><strong>${category}</strong>${options}</div>`;
      }).join('');
      methodSelect.value=String(methods[0].method);
      root.querySelector('[data-jyyr-select-label]').textContent=methods[0].name;
      methodTrigger.disabled=false;
      submit.disabled=false;
      methodSelect.dispatchEvent(new Event('change',{bubbles:true}));
      updateLimits();
    }catch(error){
      methodMenu.innerHTML='<button class="jyyr-select-option" type="button" role="option" data-jyyr-select-option data-value="" data-label="Metode deposit tidak dapat dimuat" disabled>Metode deposit tidak dapat dimuat</button>';
      root.querySelector('[data-jyyr-select-label]').textContent='Metode deposit tidak dapat dimuat';
      if(message){message.textContent=error.message||'Metode deposit Sprintpedia gagal dimuat.';message.classList.add('is-error');}
    }
  };
  const updateLimits=()=>{
    const option=[...(methodMenu?.querySelectorAll('[data-jyyr-select-option]')||[])]
      .find(item=>item.dataset.value===String(methodSelect?.value||''));
    const min=Number(option?.dataset.min),max=Number(option?.dataset.max);
    const needsPhone=option?.dataset.category==='E-Wallet';
    if(phoneField)phoneField.hidden=!needsPhone;
    if(phoneInput){
      phoneInput.required=needsPhone;
      if(!needsPhone)phoneInput.value='';
    }
    if(Number.isSafeInteger(min)&&Number.isSafeInteger(max)){
      amountInput.min=String(min);
      amountInput.max=String(max);
      if(limits)limits.textContent=`Batas ${option.textContent}: ${money(min)}–${money(max)}. Jika request timeout, periksa riwayat deposit provider sebelum mencoba lagi.`;
    }
  };
  methodSelect?.addEventListener('change',updateLimits);
  loadMethods();
  form?.addEventListener('submit',async event=>{
    event.preventDefault();
    if(submit?.disabled)return;
    if(message){message.textContent='';message.classList.remove('is-error');}
    if(result){result.hidden=true;result.innerHTML='';}
    const data=new FormData(form);
    const amount=Number(data.get('amount'));
    const selectedMethod=[...(methodMenu?.querySelectorAll('[data-jyyr-select-option]')||[])]
      .find(item=>item.dataset.value===String(methodSelect?.value||''));
    const min=Number(selectedMethod?.dataset.min),max=Number(selectedMethod?.dataset.max);
    if(!Number.isSafeInteger(amount)||amount<min||amount>max){
      if(message){message.textContent=`Nominal deposit harus ${money(min)}–${money(max)} untuk metode ini.`;message.classList.add('is-error');}
      return;
    }
    submit.disabled=true;
    submit.textContent='Mengirim…';
    try{
      const deposit=await window.JYYRApi.request('/api/owner/sprintpedia/deposit',{
        method:'POST',body:{method:String(data.get('method')||'').trim(),amount,
          phoneNumber:String(data.get('phoneNumber')||'').trim()||undefined}
      });
      if(result){
        const checkout=deposit.redirectUrl?`<a class="button button-secondary button-small" href="${esc(deposit.redirectUrl)}" target="_blank" rel="noopener noreferrer">Lanjutkan pembayaran</a>`:'';
        result.innerHTML=`<article class="dwigital-deposit-card"><div class="dwigital-deposit-heading"><strong>Deposit #${esc(deposit.depositId)}</strong><span class="dwigital-status dwigital-status-pending">Menunggu pembayaran</span></div><dl><div><dt>Nominal</dt><dd>${esc(money(deposit.amount))}</dd></div><div><dt>Saldo provider tertera</dt><dd>${esc(providerBalanceMoney(deposit.balance))}</dd></div></dl><p>${esc(deposit.description)}</p>${checkout}</article>`;
        result.hidden=false;
      }
      if(message)message.textContent='Instruksi deposit berhasil dibuat.';
      if(deposit.historyEntry)addHistoryEntry(deposit.historyEntry);
      if(!deposit.historySaved&&message){message.textContent='Deposit berhasil dibuat, tetapi gagal tersimpan ke riwayat lokal. Catat ID provider ini sebelum meninggalkan halaman.';message.classList.add('is-error');}
    }catch(error){
      if(message){message.textContent=`${error.message||'Deposit gagal dibuat.'} Jika hasil request tidak pasti, periksa riwayat deposit Sprintpedia sebelum mencoba lagi.`;message.classList.add('is-error');}
    }finally{
      submit.disabled=false;
      submit.textContent='Buat instruksi deposit';
    }
  });
})();

/* Owner Dwigital finance */
(()=>{
  const root=document.querySelector('[data-owner-dwigital-finance]');
  if(!root)return;
  const api=window.JYYRApi;
  const form=root.querySelector('[data-dwigital-deposit-form]');
  const message=root.querySelector('[data-dwigital-message]');
  const current=root.querySelector('[data-dwigital-current-deposit]');
  const amountInput=form?.elements.amount;
  const pendingKey='jyyr-dwigital-deposit-request';
  const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[char]));

  const getPending=()=>{
    try{return JSON.parse(sessionStorage.getItem(pendingKey)||'null');}catch{return null;}
  };
  const setMessage=(text,isError=false)=>{
    if(!message)return;
    message.textContent=text;
    message.classList.toggle('is-error',isError);
  };
  const money=value=>window.JYYR?.formatIDR?.(value)||`Rp ${Number(value||0).toLocaleString('id-ID')}`;
  const safeCheckout=value=>{
    try{const url=new URL(String(value||''));return url.protocol==='https:'?url.href:'';}catch{return '';}
  };
  const renderDeposit=deposit=>{
    if(!current||!deposit)return;
    const checkout=safeCheckout(deposit.checkout_url);
    current.hidden=false;
    current.innerHTML=`<article class="dwigital-deposit-card"><div class="dwigital-deposit-heading"><strong>${esc(deposit.ref_id||'Menunggu rekonsiliasi')}</strong><span class="dwigital-status dwigital-status-${esc(deposit.status)}">${esc(deposit.status)}</span></div><dl><div><dt>Deposit</dt><dd>${esc(money(deposit.amount))}</dd></div><div><dt>Biaya QRIS</dt><dd>${esc(money(deposit.fee_customer))}</dd></div><div><dt>Total bayar</dt><dd>${esc(money(deposit.total_amount))}</dd></div></dl>${checkout?`<a class="button button-secondary button-small" href="${esc(checkout)}" target="_blank" rel="noopener noreferrer">Buka checkout Dwigital</a>`:''}${deposit.qr_string?`<details><summary>Lihat QR string</summary><textarea readonly rows="3">${esc(deposit.qr_string)}</textarea><button type="button" class="button button-secondary button-small" data-copy-qr>Salin QR string</button></details>`:''}</article>`;
  };
  const refreshBalance=async()=>{
    const data=await api.request('/api/owner/dwigital-finance');
    const balance=data.balance||{};
    const balanceNode=root.querySelector('[data-dwigital-balance]');
    const environment=root.querySelector('[data-dwigital-environment]');
    const tier=root.querySelector('[data-dwigital-tier]');
    const dailyLimit=root.querySelector('[data-dwigital-daily-limit]');
    const spent=root.querySelector('[data-dwigital-spent]');
    const refreshed=root.querySelector('[data-dwigital-refreshed]');
    if(balanceNode)balanceNode.textContent=balance.balance===undefined?'—':money(balance.balance);
    if(environment)environment.textContent=data.environment||'unavailable';
    if(tier)tier.textContent=balance.tier||'—';
    if(dailyLimit)dailyLimit.textContent=balance.daily_limit===undefined?'—':money(balance.daily_limit);
    if(spent)spent.textContent=balance.spent_today===undefined?'—':money(balance.spent_today);
    if(refreshed)refreshed.textContent=data.refreshedAt||'';
    const warning=root.querySelector('[data-dwigital-balance-message]');
    if(warning)warning.hidden=!data.balanceError;
    return data;
  };

  const pending=getPending();
  if(pending&&amountInput&&Number.isSafeInteger(pending.amount)){
    amountInput.value=String(pending.amount);
    amountInput.disabled=true;
    setMessage('Melanjutkan permintaan top up sebelumnya dengan kunci yang sama.');
  }

  form?.addEventListener('submit',async event=>{
    event.preventDefault();
    const amount=Number(amountInput?.value);
    if(!Number.isSafeInteger(amount)||amount<10000||amount>2000000){
      setMessage('Nominal harus bilangan bulat Rp10.000–Rp2.000.000.',true);
      return;
    }
    let requestState=getPending();
    if(!requestState||requestState.amount!==amount){
      requestState={amount,key:crypto.randomUUID()};
      sessionStorage.setItem(pendingKey,JSON.stringify(requestState));
    }
    if(amountInput)amountInput.disabled=true;
    const submit=form.querySelector('[data-dwigital-create]');
    if(submit)submit.disabled=true;
    setMessage('Menghubungi Dwigital…');
    try{
      const result=await api.request('/api/owner/dwigital-finance/deposits',{
        method:'POST',body:{amount,idempotencyKey:requestState.key}
      });
      sessionStorage.removeItem(pendingKey);
      renderDeposit(result.deposit||result);
      setMessage('Instruksi top up berhasil dibuat. Periksa biaya QRIS dan total sebelum membayar.');
      if((result.deposit||result).status==='paid')await refreshBalance();
      window.setTimeout(()=>window.location.reload(),1200);
    }catch(error){
      if(error.code&&error.code!=='DWIGITAL_DEPOSIT_RESULT_UNKNOWN'){
        sessionStorage.removeItem(pendingKey);
        if(amountInput)amountInput.disabled=false;
      }
      setMessage(error.code==='DWIGITAL_DEPOSIT_RESULT_UNKNOWN'
        ?'Hasil deposit belum diketahui. Top up baru ditahan; halaman akan dimuat ulang untuk rekonsiliasi.'
        :(error.message||'Deposit tidak dapat dibuat.'),true);
      if(error.code==='DWIGITAL_DEPOSIT_RESULT_UNKNOWN')window.setTimeout(()=>window.location.reload(),1200);
      else if(submit)submit.disabled=false;
    }
  });

  root.querySelector('[data-dwigital-refresh]')?.addEventListener('click',async event=>{
    const button=event.currentTarget;
    button.disabled=true;
    try{await refreshBalance();setMessage('Saldo Dwigital diperbarui.');}
    catch(error){setMessage(error.message||'Saldo live belum dapat dimuat.',true);}
    finally{button.disabled=false;}
  });

  root.addEventListener('click',async event=>{
    const statusButton=event.target.closest('[data-dwigital-status]');
    if(statusButton){
      statusButton.disabled=true;
      try{
        await api.request(`/api/owner/dwigital-finance/deposits/${encodeURIComponent(statusButton.dataset.dwigitalStatus)}/status`);
        window.location.reload();
      }catch(error){setMessage(error.message||'Status deposit belum dapat diperbarui.',true);statusButton.disabled=false;}
      return;
    }
    const copyButton=event.target.closest('[data-copy-qr]');
    if(copyButton){
      const text=copyButton.closest('details')?.querySelector('textarea')?.value||'';
      try{await navigator.clipboard.writeText(text);window.JYYRToast?.success('QR string berhasil disalin.');}
      catch{setMessage('QR string tidak dapat disalin otomatis. Silakan salin teks secara manual.',true);}
      return;
    }
    const confirmButton=event.target.closest('[data-reconcile-not-created]');
    if(confirmButton){
      const reconcileForm=confirmButton.closest('[data-dwigital-reconcile-form]');
      const reason=String(reconcileForm?.elements.reason?.value||'').trim();
      if(reason.length<5){setMessage('Isi alasan rekonsiliasi minimal 5 karakter.',true);return;}
      confirmButton.disabled=true;
      try{
        await api.request(`/api/owner/dwigital-finance/deposits/${encodeURIComponent(reconcileForm.dataset.depositId)}/reconcile`,{
          method:'POST',body:{confirmedNotCreated:true,reason}
        });
        sessionStorage.removeItem(pendingKey);
        window.location.reload();
      }catch(error){setMessage(error.message||'Rekonsiliasi gagal.',true);confirmButton.disabled=false;}
    }
  });

  root.querySelector('[data-dwigital-reconcile-form]')?.addEventListener('submit',async event=>{
    event.preventDefault();
    const reconcileForm=event.currentTarget;
    const providerRefId=String(reconcileForm.elements.providerRefId?.value||'').trim();
    const reason=String(reconcileForm.elements.reason?.value||'').trim();
    if(!providerRefId||reason.length<5){setMessage('Masukkan reference dan alasan rekonsiliasi yang benar.',true);return;}
    const button=reconcileForm.querySelector('[data-reconcile-link]');
    button.disabled=true;
    try{
      await api.request(`/api/owner/dwigital-finance/deposits/${encodeURIComponent(reconcileForm.dataset.depositId)}/reconcile`,{
        method:'POST',body:{providerRefId,reason}
      });
      sessionStorage.removeItem(pendingKey);
      window.location.reload();
    }catch(error){setMessage(error.message||'Reference atau nominal tidak cocok.',true);button.disabled=false;}
  });
})();

/* JYYR HISTORY REFERENCE COPY */
document.addEventListener('click', async event => {
  const button = event.target instanceof Element
    ? event.target.closest('[data-history-reference-copy]')
    : null;

  if (!button || button.disabled) return;

  const value = button.getAttribute('data-copy-value') || '';
  if (!value) return;

  event.preventDefault();

  try {
    let copied = false;

    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(value);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (!copied) {
      const field = document.createElement('textarea');
      field.value = value;
      field.setAttribute('readonly', '');
      field.style.cssText =
        'position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none';

      document.body.appendChild(field);
      field.select();

      try {
        copied = document.execCommand('copy');
      } finally {
        field.remove();
      }
    }

    if (!copied) throw new Error('Clipboard unavailable');

    window.JYYRToast?.success('ID lengkap berhasil disalin.');
  } catch {
    window.JYYRToast?.error('Gagal menyalin ID lengkap.');
  }
});
