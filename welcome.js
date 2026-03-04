// Lapsed - welcome page script

(() => {
  const closeBtn = document.getElementById('closeBtn');
  const shortcutDisplay = document.getElementById('shortcutDisplay');

  // Update shortcut display based on OS
  const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
  if (shortcutDisplay && isMac) {
    shortcutDisplay.innerHTML = '<kbd>⌘</kbd> + <kbd>Shift</kbd> + <kbd>L</kbd>';
  }

  closeBtn.addEventListener('click', (e) => {
    e.preventDefault();
    
    // Programmatically open the extension popup (Chrome 99+)
    if (typeof chrome !== 'undefined' && chrome.action && chrome.action.openPopup) {
      chrome.action.openPopup();
    }
    
    // Close the welcome tab to return the user to their browsing
    window.close();
  });
})();
