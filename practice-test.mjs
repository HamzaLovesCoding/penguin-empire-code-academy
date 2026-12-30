// Runs in the page via Puppeteer. Use the same controls as students so a
// broken widget can't leave a required lesson impossible to finish.
export function solvePractice() {
  const all = (selector, root = document) => [...root.querySelectorAll(selector)];
  all(".challenge").forEach((ch) => {
    all(".blank", ch).forEach((el) => { el.textContent = el.dataset.answer.split("|")[0]; });
    all(".answer-input", ch).forEach((el) => { el.value = el.dataset.answer.split("|")[0]; });
    ch.querySelector("[data-correct] input")?.click();
    all(".match-item[data-match]", ch).forEach((left) => {
      left.click();
      ch.querySelector(`[data-key="${left.dataset.match}"]`).click();
    });
    const rows = all(".order-item", ch);
    rows.sort((a, b) => a.dataset.pos - b.dataset.pos).forEach((row, index) => {
      for (let moves = 0; moves < rows.length && all(".order-item", ch)[index] !== row; moves++) {
        row.querySelector(".move-up").click();
      }
    });
    ch.querySelector(".check-btn")?.click();
  });
  all(".canid").forEach((box) => {
    all(".ci-input", box).forEach((el, i) => { el.value = String(i + 2); });
    box.querySelector(".check-btn").click();
  });
  all(".dspanel").forEach((dp) => {
    for (const answer of ["code", "network", "disabled", "joystick", "nothing"]) {
      dp.querySelector(`[data-v="${answer}"]`).click();
      dp.querySelector(".ds-next").click();
    }
  });
  all(".checkpoint").forEach((cp) => {
    all(".cp-q [data-correct] input", cp).forEach((el) => el.click());
    cp.querySelector(".check-btn").click();
  });
}
