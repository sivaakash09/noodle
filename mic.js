// Asks Chrome for microphone access once, so the side panel can use voice afterwards.
async function ask() {
  const msg = document.getElementById('msg');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
    msg.textContent = 'Done. You can close this tab and go back to Noodle and tap the mic.';
  } catch (e) {
    msg.textContent = 'Microphone was not allowed (' + e.name + '). Click the icon at the left of the address bar to change it, then try again.';
  }
}
document.getElementById('allow').addEventListener('click', ask);
ask();
