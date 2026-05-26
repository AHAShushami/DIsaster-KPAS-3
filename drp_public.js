const URL_DRP = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vTWpgFSm-I06bmNuadgkPmAFM9sC85fkw9QF-3vtpykk-NRa061DVYRBPv9tW2NjDfjtXCq6xCCKysY/pub?output=csv';
let publicDRPData = [];
let predictiveData = null;
let map;
let markersGroup;
let mapInitialized = false;

function switchTab(tabId) {
    // Update Buttons
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.classList.remove('active');
        if(btn.getAttribute('onclick').includes(tabId)) {
            btn.classList.add('active');
        }
    });

    // Update Views
    document.querySelectorAll('.view').forEach(view => {
        view.classList.remove('active');
    });
    document.getElementById(tabId).classList.add('active');

    // Handle Map rendering bug if it was hidden during init
    if(tabId === 'predictView' && mapInitialized && map) {
        setTimeout(() => map.invalidateSize(), 100);
    }
}

// 1. Fetch Predictive Data
fetch('predictive_data.json')
    .then(r => r.ok ? r.json() : null)
    .then(data => {
        predictiveData = data;
        // 2. Fetch DRP Data
        Papa.parse(URL_DRP, {
            download: true,
            header: true,
            skipEmptyLines: true,
            complete: function(results) {
                publicDRPData = results.data.map(d => ({
                    tempat: d.TEMPAT || '',
                    daerah: d.DAERAH || '',
                    mukim: d.MUKIM || '',
                    riskClass: d.RISK_CLASS ? d.RISK_CLASS.trim().toUpperCase() : 'UNKNOWN',
                    lat: parseFloat(d.LATITUDE) || null,
                    lng: parseFloat(d.LONGITUDE) || null
                })).filter(d => d.tempat !== '');
                
                initDashboard();
            }
        });
    })
    .catch(e => {
        console.error("Failed to load predictive data:", e);
        document.getElementById('loading').innerHTML = "Ralat memuatkan data enjin ramalan.";
    });

function initDashboard() {
    document.getElementById('loading').style.display = 'none';
    if(predictiveData && predictiveData.last_updated) {
        document.getElementById('lastUpdated').innerText = new Date(predictiveData.last_updated).toLocaleString();
    }

    renderRawData();
    populatePredictiveFeeds();
    
    // Init Map but don't force invalidate until tab opens
    initMap();
    renderPredictions();
}

function renderRawData() {
    if(!predictiveData || !predictiveData.raw_data) return;
    const raw = predictiveData.raw_data;

    // Rain
    const tbRain = document.getElementById('rawTableRain');
    raw.rain.forEach(r => {
        tbRain.innerHTML += `<tr><td>${r.district}</td><td>${r.station}</td><td><strong>${r.rainfall_mm}</strong></td></tr>`;
    });

    // River
    const tbRiver = document.getElementById('rawTableRiver');
    raw.river.forEach(r => {
        let color = "inherit";
        if(r.status.toLowerCase().includes('bahaya')) color = "var(--danger)";
        else if(r.status.toLowerCase().includes('amaran')) color = "var(--warning)";
        tbRiver.innerHTML += `<tr><td>${r.district}</td><td>${r.station}</td><td>${r.level}</td><td style="color:${color}; font-weight:600;">${r.status}</td></tr>`;
    });

    // Siren
    const tbSiren = document.getElementById('rawTableSiren');
    if(raw.sirens) {
        raw.sirens.forEach(s => {
            let color = "inherit";
            if(s.status.toLowerCase().includes('bunyi') || s.status.toLowerCase().includes('bahaya')) color = "var(--danger)";
            tbSiren.innerHTML += `<tr><td>${s.district}</td><td>${s.station}</td><td style="color:${color}; font-weight:600;">${s.status}</td></tr>`;
        });
    }

    // Tide
    const tbTide = document.getElementById('rawTableTide');
    if(predictiveData.tide_data) {
        predictiveData.tide_data.forEach(t => {
            tbTide.innerHTML += `<tr><td>${t.date}</td><td>${t.high_tide_m}</td></tr>`;
        });
    }
}

function populatePredictiveFeeds() {
    if(!predictiveData || !predictiveData.raw_data) return;
    const raw = predictiveData.raw_data;

    // Warnings
    const wList = document.getElementById('feed-warnings');
    wList.innerHTML = '';
    let hasW = false;
    raw.warnings.forEach(w => {
        if(w.state.includes("Kedah") || w.state.includes("KEDAH")) {
            wList.innerHTML += `<li class="feed-item danger"><strong>${w.district}</strong>: Aras air di ${w.station} mencapai tahap ${w.level.toUpperCase()}!</li>`;
            hasW = true;
        }
    });
    if(!hasW) wList.innerHTML = '<li class="feed-item" style="color: var(--text-muted);">Tiada amaran aktif bagi Kedah.</li>';

    // Sirens
    const sList = document.getElementById('feed-siren');
    sList.innerHTML = '';
    let hasS = false;
    if(raw.sirens) {
        raw.sirens.forEach(s => {
            const st = s.status.toLowerCase();
            if(st.includes("bunyi") || st.includes("amaran") || st.includes("bahaya")) {
                sList.innerHTML += `<li class="feed-item danger"><strong>${s.district}</strong>: Siren berbunyi di ${s.station} (${s.status.toUpperCase()})!</li>`;
                hasS = true;
            }
        });
    }
    if(!hasS) sList.innerHTML = '<li class="feed-item" style="color: var(--text-muted);">Semua siren berada dalam keadaan normal.</li>';

    // Rivers
    const rList = document.getElementById('feed-river');
    rList.innerHTML = '';
    let hasR = false;
    raw.river.forEach(r => {
        const s = r.status.toLowerCase();
        if(s.includes("bahaya") || s.includes("amaran")) {
            const c = s.includes("bahaya") ? "danger" : "warning";
            rList.innerHTML += `<li class="feed-item ${c}"><strong>${r.district}</strong>: ${r.station} (${r.level}m) - <strong>${r.status.toUpperCase()}</strong></li>`;
            hasR = true;
        }
    });
    if(!hasR) rList.innerHTML = '<li class="feed-item" style="color: var(--text-muted);">Semua sungai dalam keadaan normal.</li>';

    // Rain
    const rainList = document.getElementById('feed-rain');
    rainList.innerHTML = '';
    let hasRain = false;
    raw.rain.forEach(r => {
        const val = parseFloat(r.rainfall_mm);
        if(val > 30) {
            const c = val > 60 ? "danger" : "warning";
            rainList.innerHTML += `<li class="feed-item ${c}"><strong>${r.district}</strong>: ${r.station} mencatat taburan <strong>${r.rainfall_mm}mm</strong></li>`;
            hasRain = true;
        }
    });
    if(!hasRain) rainList.innerHTML = '<li class="feed-item" style="color: var(--text-muted);">Tiada taburan hujan lebat direkodkan.</li>';
}

function initMap() {
    map = L.map('map').setView([6.1184, 100.3685], 8);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap'
    }).addTo(map);
    markersGroup = L.layerGroup().addTo(map);
    mapInitialized = true;
}

function renderPredictions() {
    const tbody = document.getElementById('predictionTableBody');
    const districtFilter = document.getElementById('districtFilter');
    tbody.innerHTML = '';
    
    if (markersGroup) markersGroup.clearLayers();

    const combinedPredictions = [];
    const drpDistricts = new Set();
    
    publicDRPData.forEach(drp => {
        drpDistricts.add(drp.daerah.toUpperCase());
        let threatLevel = 0;
        let reasons = ["Pemantauan Rutin DRP"];

        if(predictiveData && predictiveData.district_risks) {
            for (const [pDist, pData] of Object.entries(predictiveData.district_risks)) {
                if(pDist.toUpperCase().includes(drp.daerah.toUpperCase()) || drp.daerah.toUpperCase().includes(pDist.toUpperCase())) {
                    if(pData.level > threatLevel) {
                        threatLevel = pData.level;
                        reasons = pData.reasons;
                    }
                }
            }
        }

        combinedPredictions.push({
            name: drp.tempat,
            daerah: drp.daerah,
            mukim: drp.mukim,
            isDRP: true,
            threatLevel: threatLevel,
            reasons: reasons,
            lat: drp.lat,
            lng: drp.lng
        });
    });

    if(predictiveData && predictiveData.district_risks) {
        for (const [pDist, pData] of Object.entries(predictiveData.district_risks)) {
            if(pData.level >= 2) {
                let foundDRP = false;
                for(let drpDist of drpDistricts) {
                    if(pDist.toUpperCase().includes(drpDist) || drpDist.includes(pDist.toUpperCase())) {
                        foundDRP = true; break;
                    }
                }
                
                if(!foundDRP) {
                    combinedPredictions.push({
                        name: "Kawasan Am",
                        daerah: pDist,
                        mukim: "-",
                        isDRP: false,
                        threatLevel: pData.level,
                        reasons: pData.reasons,
                        lat: null,
                        lng: null
                    });
                }
            }
        }
    }

    combinedPredictions.sort((a, b) => b.threatLevel - a.threatLevel);

    const districts = [...new Set(combinedPredictions.map(d => d.daerah))].sort();
    districts.forEach(dist => {
        if(![...districtFilter.options].some(o => o.value === dist)) {
            const opt = document.createElement('option');
            opt.value = dist; opt.text = dist;
            districtFilter.appendChild(opt);
        }
    });

    combinedPredictions.forEach(pred => {
        const tr = document.createElement('tr');
        
        let threatBadge = `<span class="badge badge-normal">Terkawal (L0)</span>`;
        if(pred.threatLevel === 3) threatBadge = `<span class="badge badge-danger">Kritikal (L3)</span>`;
        else if(pred.threatLevel === 2) threatBadge = `<span class="badge badge-warning">Amaran (L2)</span>`;
        else if(pred.threatLevel === 1) threatBadge = `<span class="badge badge-warning" style="opacity: 0.8;">Waspada (L1)</span>`;

        let drpBadge = pred.isDRP ? `<span class="badge badge-normal">Dalam DRP</span>` : `<span class="badge badge-new">Luar DRP</span>`;

        tr.innerHTML = `
            <td style="font-weight: 600; color: var(--primary);">${pred.name}</td>
            <td><div style="font-size: 0.9rem;">${pred.daerah} / ${pred.mukim}</div></td>
            <td>${drpBadge}</td>
            <td>${threatBadge}</td>
            <td style="font-size: 0.85rem; color: var(--danger); max-width: 250px;">${pred.reasons.join(', ')}</td>
        `;
        
        if(pred.threatLevel >= 2) tr.style.background = "#fff1f2";
        
        tbody.appendChild(tr);

        if(pred.lat && pred.lng) {
            let color = '#10b981'; 
            let radius = 6;
            let className = '';

            if(pred.threatLevel >= 2) {
                color = '#ef4444'; 
                radius = 10;
                className = 'pulse-marker'; 
            } else if (pred.threatLevel === 1) {
                color = '#f59e0b'; 
                radius = 8;
            }

            const marker = L.circleMarker([pred.lat, pred.lng], {
                color: color, fillColor: color, fillOpacity: 0.8, radius: radius, className: className
            });
            
            marker.bindPopup(`
                <div style="font-family: 'Inter';">
                    <h4 style="margin: 0 0 5px; color: ${color};">${pred.name}</h4>
                    <p style="margin: 0; font-size: 0.85rem;"><strong>Daerah:</strong> ${pred.daerah}</p>
                    <p style="margin: 0; font-size: 0.85rem;"><strong>Status:</strong> ${drpBadge}</p>
                    <p style="margin: 5px 0 0 0; font-size: 0.85rem;">${threatBadge}</p>
                    <p style="margin: 5px 0 0 0; font-size: 0.8rem; color: #dc2626;">${pred.reasons.join('<br>')}</p>
                </div>
            `);
            markersGroup.addLayer(marker);
        }
    });
}
