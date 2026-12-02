(window as any).LingxiCurrentPrices={mount:async(host:HTMLElement)=>{const {mountCurrentPrices}=await import('./current-prices');return mountCurrentPrices(host);}};
