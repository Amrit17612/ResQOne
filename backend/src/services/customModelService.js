/**
 * Custom Trained Model Service (kapoorbhavya/incident_detection)
 * FastAPI + CLIP + LogisticRegression image classifier.
 * Runs as Primary AI if CUSTOM_AI_URL is configured; falls back to Gemini Vision AI
 * if unavailable, timed out, or confidence is low.
 */

const CATEGORY_TO_DEPTS = {
  FIRE: ['FIRE_RESCUE', 'POLICE', 'HOSPITAL'],
  ROAD_ACCIDENT: ['HOSPITAL', 'POLICE'],
  MEDICAL_EMERGENCY: ['HOSPITAL', 'POLICE'],
  CRIME: ['POLICE'],
  FLOOD: ['DISASTER_MANAGEMENT', 'POLICE', 'FIRE_RESCUE', 'HOSPITAL'],
  NATURAL_DISASTER: ['DISASTER_MANAGEMENT', 'POLICE', 'FIRE_RESCUE', 'HOSPITAL'],
  BUILDING_COLLAPSE: ['FIRE_RESCUE', 'DISASTER_MANAGEMENT', 'HOSPITAL', 'POLICE'],
  RESCUE_REQUEST: ['FIRE_RESCUE', 'DISASTER_MANAGEMENT', 'HOSPITAL', 'POLICE']
};

export const analyzeIncidentWithCustomModel = async ({
  imageBase64,
  imageMimeType = 'image/jpeg'
}) => {
  const baseUrl = process.env.CUSTOM_AI_URL;
  if (!baseUrl || !imageBase64) {
    return null;
  }

  try {
    const cleanBase64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
    const buffer = Buffer.from(cleanBase64, 'base64');
    const blob = new Blob([buffer], { type: imageMimeType });

    const formData = new FormData();
    formData.append('file', blob, 'incident.jpg');

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4500);

    const endpoint = `${baseUrl.replace(/\/+$/, '')}/predict/image`;
    const res = await fetch(endpoint, {
      method: 'POST',
      body: formData,
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      return null;
    }

    const pred = await res.json();
    // If custom model is unsure or flags for human review, fall back to Gemini
    if (pred.needs_human_review || (typeof pred.confidence === 'number' && pred.confidence < 0.7)) {
      return null;
    }

    const normalizedLabel = String(pred.label || 'OTHER').toUpperCase().replace(/\s+/g, '_');
    const isReal = Boolean(pred.is_real);

    return {
      isRealEmergency: isReal,
      isAuthenticPhoto: isReal,
      confidenceScore: typeof pred.confidence === 'number' ? pred.confidence : 0.75,
      severity: pred.confidence >= 0.85 ? 'HIGH' : 'MEDIUM',
      detectedCategory: normalizedLabel,
      suggestedDepartments: CATEGORY_TO_DEPTS[normalizedLabel] || ['POLICE', 'HOSPITAL'],
      summary: `Custom CLIP Model Prediction: ${normalizedLabel} (${Math.round(
        (pred.confidence || 0) * 100
      )}% confidence).`,
      rejectionReason: isReal
        ? ''
        : `Custom AI Model flagged image as non-emergency / fake (${Math.round(
            (pred.real_confidence || 0) * 100
          )}% real confidence).`
    };
  } catch (err) {
    console.warn('[Custom AI Model Fallback to Gemini]', err.message);
    return null;
  }
};
