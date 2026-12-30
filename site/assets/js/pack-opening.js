/* The card already belongs to the student. The wrapper, card back and
   motion are temporary, so skipping or closing can't affect ownership. */
window.PEopenPack = function (details, pack, art, rarity, onFinish) {
  "use strict";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  if (reduced.matches || !details.animate || !window.ResizeObserver) return null;

  const grid = details.querySelector(".pack-cards");
  const footer = details.querySelector(".pack-bottom");
  const tile = grid.querySelector(".card-tile");
  const packNo = String(pack.id + 1).padStart(2, "0");
  const stage = document.createElement("div");
  stage.className = "pack-stage";
  stage.setAttribute("aria-hidden", "true");
  stage.innerHTML = `<span class="foil-halo"></span>
    <div class="foil-pack">
      <span class="foil-seal"></span>
      <div class="foil-sleeve">
        <span class="foil-brand"><b>2551</b><span>FRC</span></span>
        <span class="foil-part">${art}</span>
        <b class="foil-name">${pack.name}</b>
        <span class="foil-series">Set ${packNo} <i></i> 1 of 4</span>
        <span class="foil-shine"></span>
      </div>
      <span class="foil-tear"></span>
    </div>`;
  const skip = document.createElement("button");
  skip.type = "button";
  skip.className = "skip-opening";
  skip.textContent = "Skip animation";
  footer.append(skip);
  grid.append(stage);
  grid.inert = true;
  details.classList.add("is-opening");
  skip.focus({ preventScroll: true });

  const animations = [];
  const ease = "cubic-bezier(.2,.72,.28,1)";
  function move(el, frames, duration, delay = 0, easing = ease, fill = "both") {
    const anim = el.animate(frames, { duration, delay, easing, fill });
    animations.push(anim);
  }

  const wrapper = stage.querySelector(".foil-pack");
  const seal = stage.querySelector(".foil-seal");
  const sleeve = stage.querySelector(".foil-sleeve");
  const back = document.createElement("span");
  back.className = "card-back";
  back.dataset.rarity = rarity;
  back.setAttribute("aria-hidden", "true");
  back.innerHTML = "<i>2551</i>";
  tile.append(back);

  let tearing, turning, announced = false;
  function announce() {
    if (announced) return;
    announced = true;
    window.PEfeel?.sound(rarity);
    if (rarity === "Rare") window.PEfeel?.confetti(110);
  }

  let done = false;
  function finish() {
    if (done) return;
    done = true;
    bounds.disconnect();
    reduced.removeEventListener("change", finish);
    const focused = document.activeElement === skip;
    clearTimeout(tearing);
    clearTimeout(turning);
    // Skipping still shows the card, so it still gets its sound. Closing doesn't.
    if (details.closest("dialog[open]")) announce();
    animations.forEach((anim) => anim.cancel());
    stage.remove();
    skip.remove();
    back.remove();
    grid.inert = false;
    details.classList.remove("is-opening");
    if (focused && details.closest("dialog[open]")) footer.querySelector("[data-collection]").focus({ preventScroll: true });
    onFinish();
  }

  // Positions are relative to the live grid, so a resize ends the motion.
  const box = { x: grid.clientWidth / 2, y: grid.clientHeight / 2, width: wrapper.offsetWidth };
  const bounds = new ResizeObserver(() => {
    if (grid.clientWidth !== 2 * box.x || grid.clientHeight !== 2 * box.y) finish();
  });
  bounds.observe(grid);
  skip.addEventListener("click", finish);
  reduced.addEventListener("change", finish);
  const x = box.x - tile.offsetLeft - tile.offsetWidth / 2;
  const y = box.y - tile.offsetTop - tile.offsetHeight / 2;
  const scale = box.width * .82 / tile.offsetWidth;
  // The better the piece, the longer the back stays up before it turns.
  const hold = { Common: 250, Uncommon: 650, Rare: 1250 }[rarity];

  try {
    move(stage.querySelector(".foil-halo"), [
      { opacity: 0, transform: "scale(.45)" },
      { opacity: 1, transform: "scale(1)", offset: .46 },
      { opacity: 0, transform: "scale(1.25)" },
    ], 1410, 0, "ease-in-out");
    move(wrapper, [
      { opacity: 0, transform: "perspective(700px) translateY(20%) scale(.72) rotateY(-28deg) rotateZ(-8deg)" },
      { opacity: 1, transform: "perspective(700px) translateY(-2%) scale(1.025) rotateY(6deg) rotateZ(2deg)", offset: .7 },
      { opacity: 1, transform: "none" },
    ], 540);
    move(stage.querySelector(".foil-shine"), [
      { transform: "translateX(-70%)" }, { transform: "translateX(70%)" },
    ], 640, 60, "ease-in-out");
    move(stage.querySelector(".foil-tear"), [
      { transform: "scaleX(0)" }, { transform: "scaleX(1)", offset: .66 }, { opacity: 0 },
    ], 270, 460, "ease-in-out");
    move(seal, [
      { transform: "none" },
      { opacity: 1, transform: "translate(7%,-56%) rotate(5deg)", offset: .38 },
      { opacity: 0, transform: "translate(44%,-160%) rotate(13deg)" },
    ], 320, 625, "ease-out");
    move(sleeve, [
      { transform: "none" },
      { opacity: 1, transform: "translateY(14%) rotate(-2deg)", offset: .42 },
      { opacity: 0, transform: "translateY(52%) rotate(-8deg) scale(.94)" },
    ], 345, 742, "ease-in");

    const inPack = `translate(${x}px, ${y}px) scale(${scale})`;
    const raised = `translate(${x}px, ${y - 10}px) scale(${(scale + 1) / 2})`;
    const turn = 1120 + hold;
    move(tile, [
      { transform: inPack, opacity: 0 },
      { transform: inPack, opacity: 1, offset: .15 },
      { transform: raised, opacity: 1 },
    ], 380, 740, "ease-in-out");
    if (rarity !== "Common") {
      const tilt = rarity === "Rare" ? 2.5 : 1.5;
      move(tile, [0, -1, 1, -1, 1, 0].map((n) => ({ transform: `${raised} rotate(${n * tilt}deg)` })),
        420, turn - 440, "ease-in-out", "forwards");
      const dark = "0 0 0 0 transparent";
      const glow = `0 0 ${rarity === "Rare" ? 56 : 30}px 4px var(--tier)`;
      move(back, [{ boxShadow: dark }, { boxShadow: glow }], hold, 1120, "ease-in", "forwards");
      move(tile.querySelector(".card-face"), [{ boxShadow: glow }, { boxShadow: dark }], 900, turn + 220, "ease-out", "forwards");
    }
    move(tile, [
      { transform: raised },
      { transform: "translateY(-6px) scale(1.04)", offset: .7 },
      { transform: "none" },
    ], 700, turn, ease, "forwards");
    move(back, [{ transform: "rotateY(0)" }, { transform: "rotateY(180deg)" }], 480, turn, "ease-in-out");
    move(tile.querySelector(".card-face"), [
      { transform: "rotateY(-180deg)" }, { transform: "rotateY(0)" },
    ], 480, turn, "ease-in-out");
    tearing = setTimeout(() => window.PEfeel?.sound("tear"), 625);
    turning = setTimeout(announce, turn + 200);
    Promise.all(animations.map((anim) => anim.finished)).then(finish, finish);
    return { finish };
  } catch {
    // Older animation implementations still get the normal collection view.
    finish();
    return null;
  }
};
