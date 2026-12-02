/**
 * Gemini Vision AI Triage & Authenticity Verification Service
 * Uses Google Gemini 2.5 Flash (Multimodal) to:
 * 1. Detect fake/emoji/cartoon/meme/trivial photos (e.g., matchstick flame, candle)
 * 2. Classify incident scale/severity (CRITICAL, HIGH, MEDIUM, LOW)
 * 3. Route verified emergencies to the exact required departments
 */

const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

export const analyzeIncidentWithGemini = async ({
  imageBase64,
  imageMimeType = 'image/jpeg',
  category,
  subcategory,
  title,
  description
}) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !imageBase64) {
    return null;
  }

  try {
    // Strip data URL prefix if present
    const cleanBase64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;

    const systemPrompt = `You are an AI Emergency Triage & Authenticity Verification Engine for ResQOne.
Analyze the attached image along with the citizen's report:
- Reported Category: ${category || 'UNKNOWN'}
- Subcategory: ${subcategory || 'NONE'}
- Title: ${title || ''}
- Description: ${description || ''}

Evaluate strictly and return ONLY valid JSON with this exact schema:
{
  "isRealEmergency": boolean,
  "isAuthenticPhoto": boolean,
  "confidenceScore": number,
  "severity": "CRITICAL" | "HIGH" | "MEDIUM" | "LOW",
  "detectedCategory": "FIRE" | "ROAD_ACCIDENT" | "MEDICAL_EMERGENCY" | "CRIME" | "NATURAL_DISASTER" | "RESCUE_REQUEST" | "OTHER",
  "suggestedDepartments": string[],
  "summary": string,
  "rejectionReason": string
}

Rules:
1. Fake / Trivial Detection:
   - If the image is an emoji, cartoon, meme, drawing, screenshot of text/icons, or unrelated selfie/object -> set "isAuthenticPhoto": false, "isRealEmergency": false, "confidenceScore": 0.95, and explain in "rejectionReason".
   - If the image shows a trivial/non-emergency flame (like a matchstick, lighter, candle, stove) -> set "isRealEmergency": false, "isAuthenticPhoto": true, "confidenceScore": 0.95, "rejectionReason": "Trivial/non-emergency flame detected (matchstick/candle/lighter). Not a reportable fire emergency."
2. Severity & Scale:
   - Bus/truck collision, multi-vehicle pileup, overturned heavy vehicle, large building/forest fire, severe structural collapse -> "CRITICAL" or "HIGH".
   - Standard car/auto accident or moderate hazard -> "MEDIUM".
   - Minor bike/scooter slip or minor fender-bender -> "LOW".
3. Smart Department Routing (allowed values: "POLICE", "FIRE_RESCUE", "HOSPITAL", "DISASTER_MANAGEMENT"):
   - Building/City Fire -> ["FIRE_RESCUE", "POLICE", "HOSPITAL"]
   - Forest/Wildland Fire -> ["FIRE_RESCUE", "DISASTER_MANAGEMENT"]
   - Road Accident -> ["HOSPITAL", "POLICE"] (add "FIRE_RESCUE" ONLY if fire or trapped victims are visible)
   - Medical Emergency -> ["HOSPITAL"]
   - Crime -> ["POLICE"]
   - Natural Disaster / Flood / Collapse -> ["DISASTER_MANAGEMENT", "FIRE_RESCUE", "POLICE", "HOSPITAL"]
4. Confidence Score:
   - 0.0 to 1.0 representing how confident you are in the classification and authenticity.
   - If image is blurry, dark, or ambiguous -> set confidenceScore < 0.70 so a human Central Admin can manually review.`;

    const response = await fetch(`${GEMINI_ENDPOINT}?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: systemPrompt },
              {
                inlineData: {
                  mimeType: imageMimeType,
                  data: cleanBase64
                }
              }
            ]
          }
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json'
        }
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      console.warn('[Gemini Triage API Warning]', response.status, errText);
      return null;
    }

    const result = await response.json();
    const rawText = result?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;

    const parsed = JSON.parse(rawText);
    return {
      isRealEmergency: Boolean(parsed.isRealEmergency),
      isAuthenticPhoto: Boolean(parsed.isAuthenticPhoto),
      confidenceScore: typeof parsed.confidenceScore === 'number' ? parsed.confidenceScore : 0.5,
      severity: ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].includes(parsed.severity)
        ? parsed.severity
        : 'MEDIUM',
      detectedCategory: parsed.detectedCategory || category || 'OTHER',
      suggestedDepartments: Array.isArray(parsed.suggestedDepartments)
        ? parsed.suggestedDepartments.filter((d) =>
            ['POLICE', 'FIRE_RESCUE', 'HOSPITAL', 'DISASTER_MANAGEMENT'].includes(d)
          )
        : [],
      summary: parsed.summary || 'Analyzed by Gemini Vision AI',
      rejectionReason: parsed.rejectionReason || ''
    };
  } catch (err) {
    console.warn('[Gemini Triage Error]', err.message);
    return null;
  }
};
