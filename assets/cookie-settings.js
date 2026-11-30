(function () {
  'use strict';

  const key = 'medallion.cookie-settings.v1';
  const maxAge = 180 * 24 * 60 * 60 * 1000;
  let preferences;
  try {
    const stored = JSON.parse(localStorage.getItem(key) || 'null');
    if (stored && typeof stored.savedAt === 'number' && Date.now() - stored.savedAt < maxAge) {
      preferences = { display: stored.display === true, referrals: stored.referrals === true };
    }
  } catch { /* Optional storage remains off. */ }

  function clearDisabledStorage() {
    try {
      if (!preferences?.display) {
        localStorage.removeItem('medallion-display-currency');
        localStorage.removeItem('medallion.remembered-name');
      }
      if (!preferences?.referrals) sessionStorage.removeItem('medallion.referral.v1');
      if (!preferences) localStorage.removeItem(key);
    } catch { /* The browser can prevent storage access. */ }
  }
  clearDisabledStorage();

  window.MedallionCookies = {
    allows(purpose) { return preferences?.[purpose] === true; },
  };

  function bindSettings() {
    let dialog;
    let trigger;

    function open(button) {
      trigger = button;
      if (!dialog) {
        dialog = document.createElement('dialog');
        dialog.className = 'cookie-settings';
        dialog.setAttribute('aria-labelledby', 'cookie-settings-title');
        dialog.innerHTML = [
          '<h2 id="cookie-settings-title">Cookie settings</h2>',
          '<p>Choose what this website can save in your browser. Optional storage is off until you allow it. <a href="/cookies">Read the Cookie Policy</a>.</p>',
          '<label><input type="checkbox" name="display"> Remember display preferences</label>',
          '<label><input type="checkbox" name="referrals"> Remember a partner referral as you browse</label>',
          '<div class="cookie-settings-actions">',
          '<button type="button" data-choice="reject">Reject optional</button>',
          '<button type="button" data-choice="allow">Allow all</button>',
          '<button type="button" data-choice="save">Save choices</button>',
          '<button type="button" data-choice="close">Close</button>',
          '</div>',
        ].join('');
        dialog.addEventListener('close', () => trigger?.focus());
        dialog.addEventListener('click', (event) => {
          const choice = event.target.closest('button[data-choice]')?.dataset.choice;
          if (!choice) return;
          if (choice !== 'close') {
            preferences = {
              display: choice === 'allow' || (choice === 'save' && dialog.querySelector('[name="display"]').checked),
              referrals: choice === 'allow' || (choice === 'save' && dialog.querySelector('[name="referrals"]').checked),
            };
            clearDisabledStorage();
            try { localStorage.setItem(key, JSON.stringify({ ...preferences, savedAt: Date.now() })); } catch { /* Use current page choices. */ }
            document.dispatchEvent(new Event('medallion-cookie-settings-changed'));
          }
          dialog.close();
        });
        document.body.appendChild(dialog);
      }
      if (dialog.open) return;
      dialog.querySelector('[name="display"]').checked = preferences?.display === true;
      dialog.querySelector('[name="referrals"]').checked = preferences?.referrals === true;
      dialog.showModal();
    }

    document.querySelectorAll('[data-cookie-settings]').forEach((button) => {
      button.hidden = false;
      button.addEventListener('click', () => open(button));
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindSettings);
  else bindSettings();
})();
