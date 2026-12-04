(function() {
      // Direct 1-Tap Whop Checkout Redirect (Broken iframe modal removed — matches TOM production standard)
      window.openGbaWhopCheckoutModal = function(plan) {
        if (typeof window.navigateToGbaWhopDirect === 'function') {
          return window.navigateToGbaWhopDirect(plan);
        }
        var fallbackPlan = (typeof window.resolveGbaWhopPlan === 'function')
          ? window.resolveGbaWhopPlan(plan)
          : { purchase_url: 'https://whop.com/checkout/plan_j2eaOW4jizw2M' };
        window.location.href = (fallbackPlan && fallbackPlan.purchase_url) || 'https://whop.com/checkout/plan_j2eaOW4jizw2M';
        return true;
      };
      window.selectGbaWhopPlan = function(plan) {
        return window.openGbaWhopCheckoutModal(plan);
      };
      window.closeGbaWhopCheckoutModal = function() {};
      window.openGbaVipWaitlistModal = window.openGbaWhopCheckoutModal;
      window.closeGbaVipWaitlistModal = window.closeGbaWhopCheckoutModal;
    })();
