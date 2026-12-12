
(function () {
    "use strict";

    const root = document.documentElement;

    const powerButton  = document.getElementById("powerButton");
    const powerMessage = document.getElementById("powerMessage");

    const cpuFrequency = document.getElementById("cpuFrequency");
    const circuitLayer = document.getElementById("circuitLayer");

    const loadSlider   = document.getElementById("loadSlider");
    const loadValue    = document.getElementById("loadValue");
    const stressButton = document.getElementById("stressButton");

    const statLoad     = document.getElementById("statLoad");
    const statTemp     = document.getElementById("statTemp");
    const statFreq     = document.getElementById("statFreq");
    const statCycles   = document.getElementById("statCycles");
    const thermalState = document.getElementById("thermalState");

    const SVG_NS  = "http://www.w3.org/2000/svg";
    const AMBIENT = 28;
    const MAX_TEMP = 95;
    const THROTTLE_TEMP = 88;

    let isRunning = false;
    let isBooting = false;
    let stressActive = false;

    let load = 0;
    let targetLoad = 0;
    let temperature = 22;
    let heat = 0;
    let throttling = false;
    let cycleCount = 0;

    let bootInterval = null;
    let lastFrame = performance.now();

    const modules = ["ram", "gpu", "storage", "io"];

    const dataRoutes = [
        { color: "#45baff", d: "M 155 107 H 240 Q 270 107 290 145 L 380 205" },
        { color: "#ff5265", d: "M 845 107 H 760 Q 730 107 710 145 L 620 205" },
        { color: "#65e9ad", d: "M 155 453 H 240 Q 270 453 290 415 L 380 355" },
        { color: "#ff9d42", d: "M 620 355 L 710 415 Q 730 453 760 453 H 845" }
    ];

    const packets = [];

    function setText(el, value) {
        if (el.textContent !== value) el.textContent = value;
    }

    function createSVGElement(name, attributes) {
        const element = document.createElementNS(SVG_NS, name);
        Object.entries(attributes || {}).forEach(([key, value]) => {
            element.setAttribute(key, value);
        });
        return element;
    }

    function createCircuits() {

        circuitLayer.innerHTML = "";

        dataRoutes.forEach((route, index) => {

            const path = createSVGElement("path", { d: route.d, class: "circuit-path" });
            const core = createSVGElement("path", { d: route.d, class: "circuit-core", stroke: route.color });
            const glow = createSVGElement("path", { d: route.d, class: "circuit-glow", stroke: route.color });

            circuitLayer.append(path, core, glow);

            const length = path.getTotalLength();

            for (let i = 0; i < 3; i++) {

                const element = createSVGElement("circle", {
                    r: 3 + Math.random() * 2,
                    fill: "currentColor",
                    class: "data-packet"
                });

                element.style.color = route.color;
                circuitLayer.appendChild(element);

                packets.push({
                    path: path,
                    length: length,
                    element: element,
                    progress: Math.random() * length,
                    speed: 100 + Math.random() * 100,
                    radius: 3 + Math.random() * 2,
                    delay: index * 0.8 + i * 0.7,
                    active: false
                });
            }
        });
    }

    createCircuits();

    function updateModules(status) {
        modules.forEach(name => {
            const module = document.querySelector(`[data-module="${name}"]`);
            const state = module.querySelector(".module-state");
            state.textContent = status ? "ACTIVE" : "STANDBY";
        });
    }

    function updatePackets(dt) {

        const speedFactor = 0.35 + (load / 100) * 1.75;
        const now = performance.now();

        packets.forEach((packet, index) => {

            if (!packet.active) {
                packet.delay -= dt;
                if (packet.delay <= 0) {
                    packet.active = true;
                } else {
                    packet.element.style.opacity = "0";
                    return;
                }
            }

            packet.progress += packet.speed * speedFactor * dt;

            if (packet.progress >= packet.length) {
                packet.progress = 0;
                packet.delay = 0.5 + Math.random() * 1.5;
                packet.speed = 100 + Math.random() * 120;
                packet.active = false;
                packet.element.style.opacity = "0";
                return;
            }

            const point = packet.path.getPointAtLength(packet.progress);

            packet.element.setAttribute("cx", point.x);
            packet.element.setAttribute("cy", point.y);

            packet.element.setAttribute(
                "r",
                packet.radius + Math.sin(now / 100 + index) * 0.8
            );

            packet.element.style.opacity = "1";
        });
    }

    function resetPackets() {
        packets.forEach(packet => {
            packet.progress = Math.random() * packet.length;
            packet.delay = Math.random() * 1.6;
            packet.active = false;
            packet.element.style.opacity = "0";
        });
    }

    function hidePackets() {
        packets.forEach(packet => {
            packet.active = false;
            packet.progress = 0;
            packet.element.style.opacity = "0";
        });
    }

    function updatePhysics(dt) {

        const desired = isRunning ? targetLoad : 0;
        load += (desired - load) * Math.min(1, dt * 2.5);

        if (desired === 0 && load < 0.4) load = 0;

        const targetTemp = isRunning
            ? AMBIENT + (load / 100) * (MAX_TEMP - AMBIENT)
            : 22;

        const rate = targetTemp > temperature ? 0.55 : 0.30;

        temperature += (targetTemp - temperature) * Math.min(1, dt * rate);

        throttling = isRunning && temperature > THROTTLE_TEMP;

        heat = Math.max(0, Math.min(1, (temperature - 30) / 62));

        cycleCount += load * dt * 950;
    }

    function render() {

        const hue = Math.round(36 - heat * 36);
        const light = Math.round(55 + heat * 13);

        root.style.setProperty("--heat", heat.toFixed(3));
        root.style.setProperty("--hot", "hsl(" + hue + ", 100%, " + light + "%)");

        const freq = isRunning
            ? (2.4 + (load / 100) * 1.5) * (throttling ? 0.62 : 1)
            : 0;

        setText(cpuFrequency, freq.toFixed(2) + " GHz");
        setText(statFreq, freq.toFixed(2) + " GHz");

        setText(statLoad, Math.round(load) + "%");
        setText(statTemp, isRunning ? Math.round(temperature) + " °C" : "-- °C");
        setText(statCycles, Math.round(cycleCount).toLocaleString("en-US"));

        document.body.classList.toggle("throttling", throttling);

        let state = "offline";

        if (isRunning) {
            state = throttling ? "critical"
                  : temperature > 70 ? "high"
                  : "nominal";
        }

        thermalState.className = "thermal-state " + state;

        setText(thermalState,
            state === "critical" ? "CRITICAL"   :
            state === "high"     ? "HIGH LOAD"  :
            state === "nominal"  ? "NOMINAL"    : "OFFLINE"
        );
    }

    function loop(timestamp) {

        const dt = Math.min((timestamp - lastFrame) / 1000, 0.05);
        lastFrame = timestamp;

        updatePhysics(dt);

        if (isRunning) updatePackets(dt);

        render();

        requestAnimationFrame(loop);
    }

    requestAnimationFrame(loop);

    function startSimulation() {

        if (isRunning || isBooting) return;

        isBooting = true;

        powerButton.disabled = true;
        powerButton.textContent = "INITIALIZING...";
        powerMessage.textContent = "INITIALIZING HARDWARE";

        document.body.classList.add("active");

        let bootStep = 0;

        bootInterval = setInterval(() => {

            bootStep++;

            if (bootStep === 1) {
                powerMessage.textContent = "POWER DISTRIBUTION ACTIVE";
            }

            if (bootStep === 2) {
                powerMessage.textContent = "INITIALIZING CPU CORE";
            }

            if (bootStep === 3) {
                updateModules(true);
                powerMessage.textContent = "CONNECTING HARDWARE";
            }

            if (bootStep === 4) {

                clearInterval(bootInterval);
                bootInterval = null;

                isBooting = false;
                isRunning = true;

                powerButton.disabled = false;
                powerButton.innerHTML =
                    '<span class="power-symbol">⏻</span> POWER OFF';

                powerMessage.textContent = "ALL SYSTEMS OPERATIONAL";

                loadSlider.disabled = false;
                stressButton.disabled = false;

                targetLoad = Number(loadSlider.value);
                temperature = 34;

                resetPackets();
            }

        }, 700);
    }

    function stopSimulation() {

        if (!isRunning || isBooting) return;

        isRunning = false;
        stressActive = false;

        document.body.classList.remove("active");

        hidePackets();

        powerButton.disabled = true;
        powerButton.textContent = "SHUTTING DOWN...";
        powerMessage.textContent = "DISCONNECTING HARDWARE";

        updateModules(false);

        loadSlider.disabled = true;
        stressButton.disabled = true;
        stressButton.textContent = "MAX STRESS";
        stressButton.classList.remove("active");

        targetLoad = 0;

        loadSlider.value = 15;
        setText(loadValue, "15%");

        setTimeout(() => {

            cycleCount = 0;

            powerMessage.textContent = "AWAITING POWER INPUT";

            powerButton.disabled = false;
            powerButton.innerHTML =
                '<span class="power-symbol">⏻</span> POWER ON';

        }, 900);
    }

    loadSlider.addEventListener("input", () => {

        const value = Number(loadSlider.value);

        setText(loadValue, value + "%");

        if (!isRunning) return;

        targetLoad = value;

        if (stressActive && value < 100) {
            stressActive = false;
            stressButton.textContent = "MAX STRESS";
            stressButton.classList.remove("active");
        }
    });

    stressButton.addEventListener("click", () => {

        if (!isRunning) return;

        stressActive = !stressActive;

        if (stressActive) {
            loadSlider.value = 100;
            targetLoad = 100;
            stressButton.textContent = "RELEASE STRESS";
            stressButton.classList.add("active");
        } else {
            loadSlider.value = 20;
            targetLoad = 20;
            stressButton.textContent = "MAX STRESS";
            stressButton.classList.remove("active");
        }

        setText(loadValue, loadSlider.value + "%");
    });

    powerButton.addEventListener("click", () => {

        if (isBooting) return;

        if (isRunning) {
            stopSimulation();
        } else {
            startSimulation();
        }
    });

})();

