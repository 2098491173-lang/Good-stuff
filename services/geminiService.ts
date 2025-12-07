
import { GoogleGenAI, Type, Modality } from "@google/genai";
import { Difficulty, Theme, FeaturedArticle, IELTSQuestion, PracticeResult, VocabWord, ShadowingResult } from "../types";

// Singleton AudioContext to prevent "max audio contexts" error
let _sharedAudioContext: AudioContext | null = null;

export const getAudioContext = (): AudioContext => {
  if (!_sharedAudioContext) {
    _sharedAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
  }
  return _sharedAudioContext;
};

// Helper to decode PCM audio
async function decodeAudioData(
  base64Data: string,
  ctx: AudioContext
): Promise<AudioBuffer> {
  const binaryString = atob(base64Data);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }

  // Ensure byte length is even for Int16Array
  if (bytes.byteLength % 2 !== 0) {
      console.warn("Audio byte length is odd, trimming last byte.");
  }

  const dataInt16 = new Int16Array(bytes.buffer, 0, Math.floor(bytes.byteLength / 2));
  const numChannels = 1;
  const frameCount = dataInt16.length / numChannels;
  
  // Create buffer with the context's sample rate (should be 24000 for this model)
  const buffer = ctx.createBuffer(numChannels, frameCount, 24000);
  const channelData = buffer.getChannelData(0);

  for (let i = 0; i < frameCount; i++) {
    channelData[i] = dataInt16[i] / 32768.0;
  }
  return buffer;
}

// 1. Generate Daily Content (Featured Articles & Questions)
export const generateDailyContent = async (themes: Theme[], difficulty: Difficulty): Promise<{ articles: FeaturedArticle[], questions: IELTSQuestion[] }> => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  
  const themeStr = themes.join(", ");
  
  const prompt = `
    Generate content for an IELTS preparation app.
    Themes: ${themeStr}
    Target Difficulty: ${difficulty}
    
    Requirements:
    1. Two short paragraphs (approx 80-100 words each) simulating excerpts from Western journals (like The Economist, Guardian) related to the selected themes. Provide English text and Chinese translation.
    2. Five IELTS Speaking questions related to the themes. 
       - IMPORTANT: Order them by difficulty/format: Questions 1-2 (Part 1 style, easier), Questions 3-4 (Part 2 style, Cue Card), Question 5 (Part 3 style, abstract/hard).
    3. For EACH question, provide:
       - The Question text in English AND Chinese.
       - 5-8 relevant high-level keywords/idioms.
       - A brief logic/structure tip.
       - A Model Answer (Sample) in English (approx 60-80 words) and its Chinese translation.
    
    Output strictly in JSON format matching this schema.
  `;

  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          articles: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                source: { type: Type.STRING },
                contentEn: { type: Type.STRING },
                contentZh: { type: Type.STRING },
              }
            }
          },
          questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                questionZh: { type: Type.STRING },
                topic: { type: Type.STRING },
                keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
                answerLogic: { type: Type.STRING },
                sampleAnswerEn: { type: Type.STRING },
                sampleAnswerZh: { type: Type.STRING },
              }
            }
          }
        }
      }
    }
  });

  const data = JSON.parse(response.text || "{}");
  
  const articles: FeaturedArticle[] = (data.articles || []).map((a: any, i: number) => ({
    id: `art-${Date.now()}-${i}`,
    title: a.title,
    source: a.source,
    contentEn: a.contentEn,
    contentZh: a.contentZh,
    theme: themes[0] || Theme.Technology, // Default to first theme
    difficulty: difficulty,
    isFavorite: false
  }));

  const questions: IELTSQuestion[] = (data.questions || []).map((q: any, i: number) => ({
    id: `q-${Date.now()}-${i}`,
    question: q.question,
    questionZh: q.questionZh || "",
    topic: i < 2 ? "Part 1 (Intro)" : i < 4 ? "Part 2 (Cue Card)" : "Part 3 (Discussion)",
    difficulty: difficulty,
    suggestedPoints: ["Use specific examples", "Explain 'why'", "Contrast past/present"],
    keywords: q.keywords || [],
    answerLogic: q.answerLogic || "",
    sampleAnswerEn: q.sampleAnswerEn || "",
    sampleAnswerZh: q.sampleAnswerZh || ""
  }));

  return { articles, questions };
};

export const fetchMoreArticles = async (theme: Theme, difficulty: Difficulty, existingIds: string[]): Promise<FeaturedArticle[]> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    // Requested Change: Generate 3 NEW articles
    const prompt = `Generate 3 NEW short IELTS reading paragraphs (different from previous ones) about ${theme}, difficulty ${difficulty}. Include English and Chinese translation. JSON format.`;
    
    const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: prompt,
        config: {
            responseMimeType: "application/json",
            responseSchema: {
                type: Type.OBJECT,
                properties: {
                    articles: {
                        type: Type.ARRAY,
                        items: {
                            type: Type.OBJECT,
                            properties: {
                                title: { type: Type.STRING },
                                source: { type: Type.STRING },
                                contentEn: { type: Type.STRING },
                                contentZh: { type: Type.STRING },
                            }
                        }
                    }
                }
            }
        }
    });
    
    const data = JSON.parse(response.text || "{}");
    return (data.articles || []).map((a: any, i: number) => ({
        id: `art-${Date.now()}-${existingIds.length + i}`,
        title: a.title,
        source: a.source,
        contentEn: a.contentEn,
        contentZh: a.contentZh,
        theme: theme,
        difficulty: difficulty,
        isFavorite: false
    }));
};

export const replaceArticle = async (theme: Theme, difficulty: Difficulty): Promise<FeaturedArticle> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    const prompt = `Generate 1 fresh IELTS reading paragraph about ${theme}, difficulty ${difficulty}. JSON format.`;
    
    const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: prompt,
        config: {
            responseMimeType: "application/json",
            responseSchema: {
                type: Type.OBJECT,
                properties: {
                     title: { type: Type.STRING },
                     source: { type: Type.STRING },
                     contentEn: { type: Type.STRING },
                     contentZh: { type: Type.STRING },
                }
            }
        }
    });

    const data = JSON.parse(response.text || "{}");
    return {
        id: `art-rep-${Date.now()}`,
        title: data.title,
        source: data.source,
        contentEn: data.contentEn,
        contentZh: data.contentZh,
        theme: theme,
        difficulty: difficulty,
        isFavorite: false
    };
};

// 2. TTS (With Shared Context & Error Handling)
export const fetchTTSAudio = async (text: string): Promise<AudioBuffer> => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  
  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: [{ parts: [{ text }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Kore' },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) throw new Error("No audio data received");

    const ctx = getAudioContext();
    return await decodeAudioData(base64Audio, ctx);
  } catch (error: any) {
    // Handle Quota Exceeded (429)
    if (error.message?.includes("429") || error.status === "RESOURCE_EXHAUSTED") {
      console.error("TTS Quota Exceeded:", error);
      throw new Error("Daily voice limit reached. Please try again later.");
    }
    console.error("TTS Error:", error);
    throw error;
  }
};

export const playTextToSpeech = async (text: string) => {
  try {
    const buffer = await fetchTTSAudio(text);
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') ctx.resume();

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start();
  } catch (error: any) {
    alert(error.message || "Failed to play audio.");
  }
};

// 3. Grading
export const gradeUserResponse = async (audioBase64: string, questionText: string): Promise<PracticeResult> => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  
  // Extract base64 data if it has a prefix
  const base64Data = audioBase64.split(',')[1] || audioBase64;

  const prompt = `
    Role: Senior IELTS Examiner.
    Task: Evaluate this audio response to the question: "${questionText}".
    
    1. Score the response (Band 0-9).
    2. Transcribe the user's speech accurately.
    3. Analyze word-level pronunciation/fluency:
       - Mark each word as 'good', 'fair', or 'poor'.
    4. Provide Chinese feedback on Fluency, Pronunciation, and Vocabulary.
    5. Provide specific actionable advice in Chinese (suggestionsZh).
    
    Output JSON.
  `;

  // Standard Flash model supports audio input in generating content
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash", 
    contents: [
      { role: 'user', parts: [{ text: prompt }, { inlineData: { mimeType: 'audio/webm', data: base64Data } }] }
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          score: { type: Type.NUMBER },
          transcript: { type: Type.STRING },
          transcriptSegments: { 
              type: Type.ARRAY, 
              items: { 
                  type: Type.OBJECT,
                  properties: {
                      word: { type: Type.STRING },
                      status: { type: Type.STRING, enum: ['good', 'fair', 'poor'] }
                  }
              }
          },
          fluencyFeedback: { type: Type.STRING },
          pronunciationFeedback: { type: Type.STRING },
          vocabularyFeedback: { type: Type.STRING },
          suggestionsZh: { type: Type.STRING },
        }
      }
    }
  });

  const result = JSON.parse(response.text || "{}");
  
  return {
    id: `res-${Date.now()}`,
    questionId: "",
    questionText,
    audioBlob: null,
    score: result.score || 0,
    transcript: result.transcript,
    transcriptSegments: result.transcriptSegments || [],
    fluencyFeedback: result.fluencyFeedback || "Keep practicing.",
    pronunciationFeedback: result.pronunciationFeedback || "Clear enunciation is key.",
    vocabularyFeedback: result.vocabularyFeedback || "Try to use more idioms.",
    suggestionsZh: result.suggestionsZh || "多加练习",
    mistakes: [],
    durationSeconds: 0,
    wordCount: (result.transcript || "").split(' ').length,
    date: new Date().toISOString()
  };
};

export const gradeShadowing = async (audioBase64: string, referenceText: string): Promise<ShadowingResult> => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  const base64Data = audioBase64.split(',')[1] || audioBase64;

  const prompt = `
    Task: Evaluate user's shadowing of the reference text: "${referenceText}".
    1. Give a similarity score (0-100).
    2. Identify word-level mispronunciations.
    3. Provide brief feedback in English (feedbackEn) AND Chinese (feedbackZh).
    
    Output JSON.
  `;
  
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: [
      { role: 'user', parts: [{ text: prompt }, { inlineData: { mimeType: 'audio/webm', data: base64Data } }] }
    ],
    config: { 
        responseMimeType: "application/json",
        responseSchema: {
            type: Type.OBJECT,
            properties: {
                score: { type: Type.NUMBER },
                feedbackEn: { type: Type.STRING },
                feedbackZh: { type: Type.STRING },
                segments: {
                    type: Type.ARRAY,
                    items: {
                        type: Type.OBJECT,
                        properties: {
                            word: { type: Type.STRING },
                            status: { type: Type.STRING, enum: ['good', 'poor'] }
                        }
                    }
                }
            }
        }
    }
  });

  const result = JSON.parse(response.text || "{}");
  return {
      score: result.score || 0,
      feedbackEn: result.feedbackEn || "Good try.",
      feedbackZh: result.feedbackZh || "继续加油。",
      segments: result.segments || []
  };
};

// 4. Vocab Lookup
export const lookupWord = async (word: string, context: string): Promise<VocabWord> => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  
  const prompt = `
    Define the word "${word}" in the context: "${context}".
    Provide:
    1. Definition in English.
    2. Definition in Chinese (definitionZh).
    3. IPA Pronunciation.
    4. An example sentence (different from context).
    JSON format.
  `;

  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          definition: { type: Type.STRING },
          definitionZh: { type: Type.STRING },
          pronunciation: { type: Type.STRING },
          exampleSentence: { type: Type.STRING },
        }
      }
    }
  });

  const data = JSON.parse(response.text || "{}");
  return {
    id: `word-${Date.now()}`,
    word,
    definition: data.definition,
    definitionZh: data.definitionZh,
    pronunciation: data.pronunciation,
    exampleSentence: data.exampleSentence,
    sourceContext: context,
    addedAt: new Date().toLocaleDateString()
  };
};
