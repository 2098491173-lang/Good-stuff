
import React, { useState, useEffect, useRef } from 'react';
import { View, Theme, Difficulty, FeaturedArticle, IELTSQuestion, PracticeResult, VocabWord, ShadowingResult } from './types';
import { generateDailyContent, fetchTTSAudio, playTextToSpeech, gradeUserResponse, lookupWord, gradeShadowing, fetchMoreArticles, replaceArticle, getAudioContext } from './services/geminiService';
import { ClickableText } from './components/ClickableText';
import { AudioVisualizer } from './components/AudioVisualizer';
import { WordModal } from './components/WordModal';
import { 
  MicrophoneIcon, 
  BookOpenIcon, 
  ClockIcon, 
  SparklesIcon, 
  StopIcon,
  PlayIcon,
  SpeakerWaveIcon,
  ArrowPathIcon,
  StarIcon,
  LightBulbIcon,
  DocumentTextIcon,
  LanguageIcon,
  PlusCircleIcon,
  ChevronRightIcon,
  AcademicCapIcon,
  TrophyIcon,
  TrashIcon,
  FaceFrownIcon,
  FaceSmileIcon,
  CheckCircleIcon,
  CheckIcon,
  XCircleIcon,
  ChartBarIcon
} from '@heroicons/react/24/solid';
import { StarIcon as StarIconOutline, ArrowPathRoundedSquareIcon, ChevronDownIcon, ChevronUpIcon, XMarkIcon, EyeIcon, EyeSlashIcon, Square2StackIcon } from '@heroicons/react/24/outline';

// --- Sub-Components ---

const Navigation: React.FC<{ current: View; onChange: (v: View) => void }> = ({ current, onChange }) => (
  <nav className="fixed bottom-0 left-0 right-0 bg-white/90 backdrop-blur-md border-t border-slate-200 pb-safe shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)] z-50">
    <div className="flex justify-around items-center h-16 max-w-md mx-auto pb-2">
      {[
        { id: 'featured', icon: SparklesIcon, label: 'Daily' },
        { id: 'practice', icon: MicrophoneIcon, label: 'Practice' },
        { id: 'history', icon: ClockIcon, label: 'History' },
        { id: 'vocab', icon: BookOpenIcon, label: 'Vocab' },
      ].map((item) => (
        <button
          key={item.id}
          onClick={() => onChange(item.id as View)}
          className={`group flex flex-col items-center w-full h-full justify-center space-y-1 transition-colors duration-200 ${
            current === item.id ? 'text-indigo-600' : 'text-slate-400 hover:text-slate-600'
          }`}
        >
          <item.icon className={`w-6 h-6 transition-transform duration-200 ${current === item.id ? 'scale-110' : 'group-hover:scale-105'}`} />
          <span className="text-[10px] font-semibold tracking-wide">{item.label}</span>
        </button>
      ))}
    </div>
  </nav>
);

// Utility to split text into sentences
const splitSentences = (text: string): string[] => {
  return text.match(/[^.!?]+[.!?]+["']?|[^.!?]+$/g) || [text];
};

const App: React.FC = () => {
  // --- State ---
  const [view, setView] = useState<View>('featured');
  
  // Selection State
  const [selectedThemes, setSelectedThemes] = useState<Theme[]>([Theme.Technology]);
  const [difficulty, setDifficulty] = useState<Difficulty>(Difficulty.Intermediate);
  
  // Data State
  const [featuredArticles, setFeaturedArticles] = useState<FeaturedArticle[]>([]);
  // Favorites Persistence: Keep track of saved articles separately
  const [savedArticles, setSavedArticles] = useState<FeaturedArticle[]>([]);
  
  const [questions, setQuestions] = useState<IELTSQuestion[]>([]);
  const [practiceHistory, setPracticeHistory] = useState<PracticeResult[]>([]);
  const [vocabList, setVocabList] = useState<VocabWord[]>([]);
  
  // UI State
  const [isLoadingContent, setIsLoadingContent] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [replacingId, setReplacingId] = useState<string | null>(null);
  
  const [isLoadingAudio, setIsLoadingAudio] = useState(false); 
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [activeQuestion, setActiveQuestion] = useState<IELTSQuestion | null>(null);
  const [gradingResult, setGradingResult] = useState<PracticeResult | null>(null);
  const [isGrading, setIsGrading] = useState(false);
  
  // Featured Page State
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [activeArticleId, setActiveArticleId] = useState<string | null>(null);
  const [shadowingMode, setShadowingMode] = useState<'read' | 'sentence' | 'full'>('read');
  const [playingSentenceIndex, setPlayingSentenceIndex] = useState<number | null>(null);
  const [isPlayingSequence, setIsPlayingSequence] = useState(false);

  // History Page State
  const [historyTab, setHistoryTab] = useState<'practice' | 'favorites'>('practice');

  // Vocab / Review State
  const [isReviewing, setIsReviewing] = useState(false);
  const [showReviewSummary, setShowReviewSummary] = useState(false);
  const [reviewQueue, setReviewQueue] = useState<VocabWord[]>([]);
  const [currentReviewIndex, setCurrentReviewIndex] = useState(0);
  const [isReviewCardFlipped, setIsReviewCardFlipped] = useState(false);
  const [sessionStats, setSessionStats] = useState({ learned: 0, hard: 0 });
  
  // Vocab Selection (Batch)
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedVocabIds, setSelectedVocabIds] = useState<Set<string>>(new Set());

  // Shadowing Recording State
  const [shadowingScores, setShadowingScores] = useState<Record<string, ShadowingResult>>({}); // key: articleId-sentenceIndex
  const [isShadowingRecording, setIsShadowingRecording] = useState<number | null>(null); // index of sentence being recorded

  // Hints & Sample Answers
  const [showHints, setShowHints] = useState(false);
  const [showSample, setShowSample] = useState(false);
  const [showSampleTranslation, setShowSampleTranslation] = useState(false);
  const [playingSample, setPlayingSample] = useState(false);
  const [samplePlaybackSpeed, setSamplePlaybackSpeed] = useState(1.0);

  // Vocab Modal State
  const [modalWord, setModalWord] = useState<Partial<VocabWord> | null>(null);
  const [isLookingUp, setIsLookingUp] = useState(false);

  // Refs
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | undefined>(undefined);
  // Remove local audioContextRef in favor of the service singleton
  const currentSourceRef = useRef<AudioBufferSourceNode | null>(null); 
  const scheduledSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const animationFrameRef = useRef<number | undefined>(undefined);

  // --- Initialization ---
  useEffect(() => {
    refreshContent();
    return () => stopAudioPlayback();
  }, []);

  // Watch for speed changes and update active source immediately
  useEffect(() => {
    if (currentSourceRef.current) {
        currentSourceRef.current.playbackRate.value = playbackSpeed;
    }
  }, [playbackSpeed]);

  const refreshContent = async () => {
    setIsLoadingContent(true);
    // CRITICAL FIX: Reset the active article so we don't try to render an ID that no longer exists in the list
    setActiveArticleId(null); 
    try {
      const { articles, questions } = await generateDailyContent(selectedThemes, difficulty);
      setFeaturedArticles(articles);
      setQuestions(questions);
    } catch (e) {
      console.error("Failed to load content", e);
    } finally {
      setIsLoadingContent(false);
    }
  };

  const toggleTheme = (t: Theme) => {
    if (selectedThemes.includes(t)) {
      if (selectedThemes.length > 1) {
        setSelectedThemes(prev => prev.filter(theme => theme !== t));
      }
    } else {
      if (selectedThemes.length < 3) {
        setSelectedThemes(prev => [...prev, t]);
      } else {
        alert("You can select up to 3 themes.");
      }
    }
  };

  const handleLoadMoreArticles = async () => {
    // Max 8 articles total (2 initial + 3 + 3)
    if (featuredArticles.length >= 8) return;
    setIsLoadingMore(true);
    try {
        const ids = featuredArticles.map(a => a.id);
        const newArticles = await fetchMoreArticles(selectedThemes[0], difficulty, ids);
        setFeaturedArticles(prev => [...prev, ...newArticles]);
    } catch (e) {
        console.error("Failed to load more", e);
    } finally {
        setIsLoadingMore(false);
    }
  };

  const handleReplaceArticle = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setReplacingId(id);
    stopAudioPlayback();
    try {
        const newArticle = await replaceArticle(selectedThemes[0], difficulty);
        setFeaturedArticles(prev => prev.map(a => a.id === id ? newArticle : a));
    } catch (e) {
        console.error("Failed to replace", e);
    } finally {
        setReplacingId(null);
    }
  };

  // --- Audio Helpers ---

  const stopAudioPlayback = () => {
    if (currentSourceRef.current) {
      try { currentSourceRef.current.stop(); } catch(e) {}
      currentSourceRef.current = null;
    }
    
    scheduledSourcesRef.current.forEach(source => {
      try { source.stop(); } catch(e) {}
    });
    scheduledSourcesRef.current = [];

    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = undefined;
    }

    setPlayingSentenceIndex(null);
    setIsPlayingSequence(false);
    setPlayingSample(false);
    setIsLoadingAudio(false);
  };

  const playAudioBuffer = (buffer: AudioBuffer, onEnded?: () => void) => {
    stopAudioPlayback();
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') ctx.resume();

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = playbackSpeed; 
    source.connect(ctx.destination);
    
    source.onended = () => {
      if (onEnded) onEnded();
    };

    currentSourceRef.current = source;
    source.start();
  };

  const playGaplessSequence = async (sentences: string[], speed: number, isSample: boolean = false) => {
    stopAudioPlayback();
    setIsLoadingAudio(true);
    if (isSample) setPlayingSample(true);
    else setIsPlayingSequence(true);

    try {
      // Use Shared Context for fetching and playback
      const ctx = getAudioContext();
      if (ctx.state === 'suspended') await ctx.resume();

      // Fetch all buffers. fetchTTSAudio now uses the SAME ctx, so buffers are compatible.
      const buffers = await Promise.all(sentences.map(s => fetchTTSAudio(s)));

      const startTime = ctx.currentTime + 0.1;
      let accumulatedTime = startTime;

      const timeline: { start: number; end: number; index: number }[] = [];
      const sources: AudioBufferSourceNode[] = [];

      buffers.forEach((buffer, index) => {
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = speed;
        source.connect(ctx.destination);
        
        const duration = buffer.duration / speed;
        source.start(accumulatedTime);
        
        timeline.push({
          start: accumulatedTime,
          end: accumulatedTime + duration,
          index: index
        });
        
        sources.push(source);
        accumulatedTime += duration;
      });

      scheduledSourcesRef.current = sources;
      // Also keep track of the last source to control speed dynamically if needed
      if(sources.length > 0) currentSourceRef.current = sources[0];

      setIsLoadingAudio(false);

      const checkHighlight = () => {
        const now = ctx.currentTime;
        // Stop if passed total duration
        if (now > accumulatedTime + 0.5) {
           stopAudioPlayback();
           return;
        }
        
        const currentItem = timeline.find(t => now >= t.start && now < t.end);
        if (currentItem) {
          setPlayingSentenceIndex(currentItem.index);
          // Update current source ref to the playing one for speed control
          if(scheduledSourcesRef.current[currentItem.index]) {
             currentSourceRef.current = scheduledSourcesRef.current[currentItem.index];
          }
        } else if (now < startTime) {
           setPlayingSentenceIndex(0); 
        }
        
        animationFrameRef.current = requestAnimationFrame(checkHighlight);
      };
      
      animationFrameRef.current = requestAnimationFrame(checkHighlight);

    } catch (e) {
      console.error("Sequence play error", e);
      stopAudioPlayback();
      // Error is handled in fetchTTSAudio with alert/log, no need to alert again if it's already caught
    }
  };

  const handleViewChange = (newView: View) => {
    stopAudioPlayback();
    setIsReviewing(false); 
    setIsSelectionMode(false); // Reset selection
    setView(newView);
  };

  // --- Handlers ---

  const handleWordClick = async (word: string, context: string) => {
    setIsLookingUp(true);
    setModalWord(null); 
    try {
      const data = await lookupWord(word, context);
      setModalWord({ ...data, word: word, sourceContext: context });
    } catch (e) {
      console.error(e);
      alert("Could not define word.");
    } finally {
      setIsLookingUp(false);
    }
  };

  const saveToVocab = () => {
    if (modalWord && modalWord.word && modalWord.definition) {
      const newWord: VocabWord = {
        id: `word-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        word: modalWord.word,
        definition: modalWord.definition,
        definitionZh: modalWord.definitionZh || '',
        pronunciation: modalWord.pronunciation || '',
        exampleSentence: modalWord.exampleSentence || '',
        sourceContext: modalWord.sourceContext || '',
        addedAt: new Date().toLocaleDateString(),
        masteryLevel: 0
      };
      setVocabList(prev => [newWord, ...prev]);
      setModalWord(null); 
    }
  };

  const deleteVocabWord = (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation(); // IMPORTANT: Prevent card click logic
    setVocabList(prev => prev.filter(w => w.id !== id));
  }

  // --- Batch Delete Handlers ---
  const toggleSelectionMode = () => {
    setIsSelectionMode(!isSelectionMode);
    setSelectedVocabIds(new Set());
  };

  const toggleWordSelection = (id: string) => {
    const newSet = new Set(selectedVocabIds);
    if (newSet.has(id)) newSet.delete(id);
    else newSet.add(id);
    setSelectedVocabIds(newSet);
  };

  const deleteSelectedWords = () => {
    if (selectedVocabIds.size === 0) return;
    if (window.confirm(`Delete ${selectedVocabIds.size} words?`)) {
        setVocabList(prev => prev.filter(w => !selectedVocabIds.has(w.id)));
        setIsSelectionMode(false);
        setSelectedVocabIds(new Set());
    }
  };

  const toggleFavorite = (article: FeaturedArticle) => {
    const isAlreadyFav = savedArticles.some(a => a.id === article.id);
    if (isAlreadyFav) {
        setSavedArticles(prev => prev.filter(a => a.id !== article.id));
    } else {
        setSavedArticles(prev => [...prev, { ...article, isFavorite: true }]);
    }
    
    // Also update current list UI if applicable
    setFeaturedArticles(prev => prev.map(a => 
      a.id === article.id ? { ...a, isFavorite: !isAlreadyFav } : a
    ));
  };

  // --- Review Mode Handlers ---

  const startReviewSession = () => {
    if (vocabList.length === 0) return;
    const shuffled = [...vocabList].sort(() => 0.5 - Math.random());
    setReviewQueue(shuffled);
    setCurrentReviewIndex(0);
    setIsReviewCardFlipped(false);
    setSessionStats({ learned: 0, hard: 0 }); // Reset stats
    setShowReviewSummary(false);
    setIsReviewing(true);
  };

  const handleReviewAction = (action: 'again' | 'hard' | 'good' | 'easy') => {
    stopAudioPlayback();
    
    const currentWord = reviewQueue[currentReviewIndex];
    let newMastery = currentWord.masteryLevel || 0;

    // Logic for stat tracking and mastery update
    let isHard = false;
    let isLearned = false;

    if (action === 'again') {
        newMastery = 0; // Reset
        isHard = true;
    }
    if (action === 'hard') {
        newMastery = 1;
        isHard = true;
    }
    if (action === 'good') {
        newMastery = Math.min((currentWord.masteryLevel || 0) + 1, 3);
        isLearned = true;
    }
    if (action === 'easy') {
        newMastery = 4; // Mastered
        isLearned = true;
    }

    setSessionStats(prev => ({
        learned: prev.learned + (isLearned ? 1 : 0),
        hard: prev.hard + (isHard ? 1 : 0)
    }));

    // Update the main vocab list with new mastery level
    setVocabList(prev => prev.map(w => w.id === currentWord.id ? { ...w, masteryLevel: newMastery, lastReviewed: new Date().toISOString() } : w));

    if (action === 'again') {
        // Re-queue to end
        setReviewQueue(prev => [...prev, currentWord]);
    }

    if (currentReviewIndex < reviewQueue.length - 1) {
        setCurrentReviewIndex(prev => prev + 1);
        setIsReviewCardFlipped(false);
    } else {
        setShowReviewSummary(true);
    }
  };

  // --- Recording Handlers ---

  const startRecording = async () => {
    stopAudioPlayback();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingTime(0);
      timerRef.current = window.setInterval(() => setRecordingTime(t => t + 1), 1000);
    } catch (err) {
      console.error("Error accessing microphone:", err);
      alert("Microphone access required.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.onstop = async () => {
        clearInterval(timerRef.current);
        setIsRecording(false);
        setIsGrading(true);
        
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = async () => {
          const base64data = reader.result as string;
          try {
            if (!activeQuestion) return;
            const result = await gradeUserResponse(base64data, activeQuestion.question);
            result.questionId = activeQuestion.id;
            result.durationSeconds = recordingTime;
            result.audioBlob = audioBlob;
            
            setGradingResult(result);
            setPracticeHistory(prev => [result, ...prev]);
          } catch (e) {
            console.error("Grading failed", e);
            alert("Grading failed. Please try again.");
          } finally {
            setIsGrading(false);
          }
        };
      };
    }
  };

  // --- Shadowing Recording Handlers ---

  const startShadowingRecord = async (index: number) => {
    try {
      stopAudioPlayback();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];
      mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) audioChunksRef.current.push(e.data); };
      mediaRecorder.start();
      setIsShadowingRecording(index);
    } catch (e) {
      alert("Microphone needed.");
    }
  };

  const stopShadowingRecord = (articleId: string, index: number, referenceText: string) => {
    if (mediaRecorderRef.current && isShadowingRecording === index) {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.onstop = async () => {
        setIsShadowingRecording(null);
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = async () => {
          const base64 = reader.result as string;
          
          setShadowingScores(prev => ({ 
            ...prev, 
            [`${articleId}-${index}`]: { score: 0, feedbackEn: "Grading...", feedbackZh: "分析中..." } 
          }));

          const result = await gradeShadowing(base64, referenceText);
          setShadowingScores(prev => ({ ...prev, [`${articleId}-${index}`]: result }));
        };
      };
    }
  };

  // --- Shared Components ---

  const renderThemeSelector = () => (
    <div className="flex gap-2 overflow-x-auto no-scrollbar pb-2">
      {Object.values(Theme).map(t => (
        <button
          key={t}
          onClick={() => toggleTheme(t)}
          className={`whitespace-nowrap px-4 py-1.5 rounded-full text-[11px] font-bold border transition-all duration-200 ${
            selectedThemes.includes(t) 
              ? 'bg-indigo-600 text-white border-indigo-600 shadow-md shadow-indigo-200' 
              : 'bg-white text-slate-500 border-slate-200 hover:border-indigo-300 hover:text-indigo-500'
          }`}
        >
          {t.split(' ')[0]} 
        </button>
      ))}
    </div>
  );

  // --- Render Views ---

  const renderFeatured = () => (
    <div className="p-5 pb-24 max-w-lg mx-auto space-y-6">
      <div className="sticky top-0 bg-slate-50/95 backdrop-blur-sm pt-2 pb-2 z-20 space-y-3">
        <div className="flex justify-between items-center">
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Daily Picks</h1>
              <p className="text-xs text-slate-500 font-medium">Curated content for you</p>
            </div>
            <div className="flex gap-2 items-center bg-white p-1 rounded-lg border border-slate-200 shadow-sm">
              <span className="text-[10px] font-bold text-slate-400 pl-1 uppercase">Speed</span>
              <select 
                  value={playbackSpeed}
                  onChange={(e) => setPlaybackSpeed(parseFloat(e.target.value))}
                  className="text-xs bg-transparent border-none outline-none font-bold text-indigo-600 pr-1 cursor-pointer"
              >
                  <option value="0.75">0.75x</option>
                  <option value="1">1.0x</option>
                  <option value="1.25">1.25x</option>
                  <option value="1.5">1.5x</option>
              </select>
            </div>
        </div>
        
        {/* Theme Selectors */}
        {renderThemeSelector()}
        
        <button 
            onClick={refreshContent} 
            className="w-full text-xs font-bold text-indigo-600 bg-indigo-50 py-3 rounded-xl flex items-center justify-center gap-2 hover:bg-indigo-100 transition-colors active:scale-95"
        >
            <ArrowPathIcon className={`w-3 h-3 ${isLoadingContent ? 'animate-spin' : ''}`} />
            {isLoadingContent ? "Curating Content..." : "Refresh Selections"}
        </button>
      </div>

      {isLoadingContent ? (
        <div className="space-y-6">
           {[1,2].map(i => <div key={i} className="h-64 bg-white rounded-2xl border border-slate-100 shadow-sm animate-pulse"></div>)}
        </div>
      ) : (
        <>
            {/* Combine current featured list with active article if it's a favorite not in list */}
            {(() => {
                // If activeArticleId is set and NOT in featuredArticles, we must render it (it's a favorite)
                let displayArticles = [...featuredArticles];
                if (activeArticleId) {
                   const inFeatured = featuredArticles.find(a => a.id === activeArticleId);
                   if (!inFeatured) {
                       const inSaved = savedArticles.find(a => a.id === activeArticleId);
                       if (inSaved) displayArticles = [inSaved]; // Just show the saved one if we clicked it from favorites
                       else displayArticles = featuredArticles; // Fallback
                   }
                }
                
                // If we are strictly viewing the 'Featured' tab normally, show the list.
                // If we clicked a favorite, show that one.
                const articlesToShow = activeArticleId && !featuredArticles.find(a => a.id === activeArticleId) 
                                       ? [savedArticles.find(a => a.id === activeArticleId)!] 
                                       : featuredArticles;

                return articlesToShow.filter(Boolean).map(article => {
                const sentences = splitSentences(article.contentEn);
                // Heuristic split for Chinese, using punctuation commonly found in translations.
                const sentencesZh = (article.contentZh || "").match(/[^。！？]+[。！？]+|[^。！？]+$/g) || [];

                const isActive = activeArticleId === article.id;
                const isReplacing = replacingId === article.id;
                // Check if favorite in the persistent list
                const isFav = savedArticles.some(a => a.id === article.id);
                
                return (
                    <div key={article.id} className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden relative transition-all duration-300 hover:shadow-md">
                        {isReplacing && (
                            <div className="absolute inset-0 bg-white/80 z-20 flex items-center justify-center backdrop-blur-sm">
                                <ArrowPathIcon className="w-8 h-8 text-indigo-500 animate-spin"/>
                            </div>
                        )}
                    {/* Header */}
                    <div className="p-5 border-b border-slate-50 bg-gradient-to-b from-slate-50 to-white flex justify-between items-start">
                        <div className="flex-1 pr-4">
                            <div className="flex flex-wrap gap-2 mb-2">
                                <span className="text-[10px] font-bold text-indigo-600 uppercase bg-indigo-50 px-2 py-0.5 rounded-md tracking-wider border border-indigo-100">{article.source}</span>
                                <span className="text-[10px] font-bold text-emerald-600 uppercase bg-emerald-50 px-2 py-0.5 rounded-md tracking-wider border border-emerald-100">
                                    {article.difficulty || "Mix"}
                                </span>
                            </div>
                            <h2 className="text-lg font-bold text-slate-800 leading-snug tracking-tight">{article.title}</h2>
                        </div>
                        <div className="flex flex-col gap-2">
                            <button onClick={() => toggleFavorite(article)} className="p-1.5 rounded-full hover:bg-slate-50 transition-colors">
                                {isFav ? <StarIcon className="w-5 h-5 text-amber-400 drop-shadow-sm" /> : <StarIconOutline className="w-5 h-5 text-slate-300" />}
                            </button>
                             <button onClick={(e) => handleReplaceArticle(article.id, e)} className="p-1.5 rounded-full hover:bg-slate-50 transition-colors group">
                                <ArrowPathRoundedSquareIcon className="w-5 h-5 text-slate-300 group-hover:text-indigo-500" />
                            </button>
                        </div>
                    </div>

                    {/* Toolbar */}
                    <div className="flex border-b border-slate-50 p-1 bg-slate-50/50">
                        <button 
                            onClick={() => { setActiveArticleId(article.id); setShadowingMode('read'); stopAudioPlayback(); }}
                            className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${
                                isActive && shadowingMode === 'read' 
                                ? 'bg-white text-indigo-600 shadow-sm' 
                                : 'text-slate-500 hover:text-slate-700'
                            }`}
                        >
                            Read & Listen
                        </button>
                        <button 
                            onClick={() => { setActiveArticleId(article.id); setShadowingMode('sentence'); stopAudioPlayback(); }}
                            className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${
                                isActive && shadowingMode === 'sentence' 
                                ? 'bg-white text-indigo-600 shadow-sm' 
                                : 'text-slate-500 hover:text-slate-700'
                            }`}
                        >
                            Shadowing
                        </button>
                    </div>

                    {/* Content */}
                    <div className="p-5">
                        {/* Read Mode */}
                        {(!isActive || shadowingMode === 'read') && (
                            <div className="space-y-4">
                            <div className="flex justify-between items-center mb-2">
                                <span className="text-xs text-slate-400 font-bold uppercase tracking-wider">Passage</span>
                                <button 
                                onClick={() => {
                                    setActiveArticleId(article.id);
                                    if (isPlayingSequence) stopAudioPlayback();
                                    else playGaplessSequence(sentences, playbackSpeed, false);
                                }}
                                disabled={isLoadingAudio && !isPlayingSequence}
                                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all ${
                                    isActive && isPlayingSequence 
                                    ? 'bg-red-50 text-red-600 hover:bg-red-100 ring-2 ring-red-100 ring-opacity-50' 
                                    : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-md shadow-indigo-200'
                                }`}
                                >
                                {isLoadingAudio && !isPlayingSequence ? <ArrowPathIcon className="w-3 h-3 animate-spin"/> :
                                    isActive && isPlayingSequence ? <StopIcon className="w-3 h-3 animate-pulse"/> : <PlayIcon className="w-3 h-3"/>}
                                {isActive && isPlayingSequence ? "Stop" : "Listen All"}
                                </button>
                            </div>
                            <div className="text-slate-700 leading-7 text-[15px] font-normal max-h-[300px] overflow-y-auto pr-1">
                                {sentences.map((sentence, idx) => (
                                <span 
                                    key={idx} 
                                    className={`transition-colors duration-200 rounded px-0.5 ${isActive && isPlayingSequence && playingSentenceIndex === idx ? 'bg-yellow-100 text-slate-900 decoration-clone' : ''}`}
                                >
                                    <ClickableText text={sentence} onWordClick={handleWordClick} className="inline" />
                                    {" "}
                                </span>
                                ))}
                            </div>
                            <details className="group mt-4 border-t border-slate-50 pt-2">
                                <summary className="flex items-center gap-2 text-xs font-bold text-slate-400 cursor-pointer hover:text-indigo-500 transition-colors list-none">
                                    <LanguageIcon className="w-3 h-3"/>
                                    <span>View Translation</span>
                                    <ChevronRightIcon className="w-3 h-3 transition-transform group-open:rotate-90" />
                                </summary>
                                <p className="mt-3 text-slate-500 text-sm leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-100">{article.contentZh}</p>
                            </details>
                            </div>
                        )}

                        {/* Shadowing Mode */}
                        {isActive && shadowingMode === 'sentence' && (
                            <div className="space-y-4">
                            {sentences.map((sentence, idx) => {
                                const scoreData = shadowingScores[`${article.id}-${idx}`];
                                const hasTranslation = sentencesZh[idx];

                                return (
                                <div key={idx} className={`p-4 rounded-xl border transition-all duration-300 ${playingSentenceIndex === idx ? 'border-indigo-400 bg-indigo-50/50' : 'border-slate-100 bg-white hover:border-slate-200'}`}>
                                    <div className="flex justify-between items-start gap-3">
                                      <div className="flex-1">
                                        {/* Highlighted Segments or Plain Text */}
                                        {scoreData && scoreData.segments ? (
                                            <p className="text-[15px] leading-relaxed flex flex-wrap gap-1">
                                                {scoreData.segments.map((seg, i) => (
                                                    <span 
                                                        key={i}
                                                        className={`px-0.5 rounded ${seg.status === 'poor' ? 'bg-red-100 text-red-700 decoration-red-300 underline decoration-wavy' : 'text-slate-700'}`}
                                                    >
                                                        {seg.word}
                                                    </span>
                                                ))}
                                            </p>
                                        ) : (
                                            <p className="text-[15px] text-slate-700 leading-relaxed">
                                                <ClickableText text={sentence} onWordClick={handleWordClick} />
                                            </p>
                                        )}
                                        {/* Chinese Meaning */}
                                        {hasTranslation && (
                                            <p className="text-xs text-slate-400 mt-2 font-medium">{hasTranslation}</p>
                                        )}
                                      </div>
                                      
                                      <button 
                                          onClick={async () => {
                                          stopAudioPlayback();
                                          setPlayingSentenceIndex(idx);
                                          const buffer = await fetchTTSAudio(sentence);
                                          playAudioBuffer(buffer, () => setPlayingSentenceIndex(null));
                                          }}
                                          className={`mt-1 p-2 rounded-full transition-all ${playingSentenceIndex === idx ? 'bg-indigo-600 text-white animate-pulse' : 'bg-indigo-50 text-indigo-500 hover:bg-indigo-100'}`}
                                      >
                                          <SpeakerWaveIcon className="w-4 h-4" />
                                      </button>
                                    </div>
                                    
                                    {scoreData && (
                                    <div className="mt-4 animate-in fade-in duration-300">
                                        <div className="flex items-center gap-2 text-xs mb-2">
                                            <span className={`font-bold px-2 py-1 rounded-md border ${scoreData.score === 0 ? 'bg-gray-50 border-gray-100 text-gray-500' : scoreData.score > 80 ? 'bg-emerald-50 border-emerald-100 text-emerald-700' : 'bg-orange-50 border-orange-100 text-orange-700'}`}>
                                            {scoreData.score === 0 ? 'Analyzing...' : `Score: ${scoreData.score}`}
                                            </span>
                                        </div>
                                        
                                        {(scoreData.feedbackEn || scoreData.feedbackZh) && (
                                            <details className="text-xs group">
                                                <summary className="list-none cursor-pointer flex items-center gap-1 text-slate-400 hover:text-indigo-600 font-bold">
                                                    Feedback 
                                                    <ChevronDownIcon className="w-3 h-3 transition-transform group-open:rotate-180"/>
                                                </summary>
                                                <div className="mt-2 p-3 bg-slate-50 rounded-lg border border-slate-100 space-y-2">
                                                    {scoreData.feedbackEn && <p className="text-slate-600">{scoreData.feedbackEn}</p>}
                                                    {scoreData.feedbackZh && <p className="text-slate-500 italic">{scoreData.feedbackZh}</p>}
                                                </div>
                                            </details>
                                        )}
                                    </div>
                                    )}

                                    <div className="mt-4">
                                    <button
                                        onPointerDown={(e) => {
                                        e.preventDefault();
                                        startShadowingRecord(idx);
                                        }}
                                        onPointerUp={(e) => {
                                        e.preventDefault();
                                        stopShadowingRecord(article.id, idx, sentence);
                                        }}
                                        onPointerLeave={(e) => {
                                        if(isShadowingRecording === idx) stopShadowingRecord(article.id, idx, sentence);
                                        }}
                                        className={`w-full py-3 rounded-xl flex items-center justify-center gap-2 text-xs font-bold transition-all touch-none select-none ${
                                        isShadowingRecording === idx 
                                        ? 'bg-gradient-to-r from-red-500 to-pink-500 text-white shadow-inner scale-95' 
                                        : 'bg-slate-50 text-slate-500 hover:bg-slate-100 active:scale-95 border border-slate-100'
                                        }`}
                                    >
                                        <MicrophoneIcon className={`w-4 h-4 ${isShadowingRecording === idx ? 'animate-pulse' : ''}`} />
                                        {isShadowingRecording === idx ? "Listening..." : "Hold to Shadow"}
                                    </button>
                                    </div>
                                </div>
                                );
                            })}
                            </div>
                        )}
                    </div>
                    </div>
                );
                })
            })()}
            
            {featuredArticles.length > 0 && featuredArticles.length < 8 && !activeArticleId && (
                <button 
                    onClick={handleLoadMoreArticles}
                    disabled={isLoadingMore}
                    className="w-full py-4 bg-white border-2 border-dashed border-slate-200 rounded-2xl text-slate-400 font-bold flex items-center justify-center gap-2 hover:bg-slate-50 hover:border-indigo-200 hover:text-indigo-400 transition-all"
                >
                    {isLoadingMore ? <ArrowPathIcon className="w-5 h-5 animate-spin" /> : <PlusCircleIcon className="w-5 h-5" />}
                    Load More Articles
                </button>
            )}
        </>
      )}
    </div>
  );

  const renderPractice = () => {
    // 1. Question List View
    if (!activeQuestion && !gradingResult) {
      return (
        <div className="p-5 pb-24 h-full flex flex-col max-w-lg mx-auto">
          {/* Header Area */}
          <div className="bg-white rounded-3xl shadow-sm border border-slate-100 p-5 mb-6 sticky top-0 z-10">
              <div className="flex justify-between items-center mb-4">
                  <div>
                    <h1 className="text-xl font-extrabold text-slate-900">Speaking Practice</h1>
                    <p className="text-xs text-slate-500">IELTS Part 1, 2 & 3</p>
                  </div>
                  <div className="relative">
                    <select 
                        value={difficulty}
                        onChange={(e) => {
                            setDifficulty(e.target.value as Difficulty);
                        }}
                        className="appearance-none bg-slate-50 border border-slate-200 text-slate-700 py-2 pl-3 pr-8 rounded-xl text-xs font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                        {Object.values(Difficulty).map(d => (
                            <option key={d} value={d}>{d}</option>
                        ))}
                    </select>
                    <ChevronDownIcon className="w-3 h-3 text-slate-500 absolute right-3 top-3 pointer-events-none" />
                  </div>
              </div>
              
              {/* Theme Selector */}
              <div className="mb-4">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2 block">Topics</span>
                {renderThemeSelector()}
              </div>

              <button 
                onClick={refreshContent}
                className="w-full bg-indigo-600 text-white text-xs font-bold py-3 rounded-xl hover:bg-indigo-700 transition-colors shadow-md shadow-indigo-200 flex items-center justify-center gap-2 active:scale-95"
              >
                 <ArrowPathIcon className={`w-3 h-3 ${isLoadingContent ? 'animate-spin' : ''}`} />
                 Generate New Questions
              </button>
          </div>
          
          <div className="space-y-4 flex-1 overflow-y-auto no-scrollbar pb-4">
            {isLoadingContent ? (
                [1,2,3].map(i => <div key={i} className="h-32 bg-white rounded-2xl animate-pulse border border-slate-100"></div>)
            ) : (
                questions.map((q, idx) => (
                <button
                    key={q.id}
                    onClick={() => { 
                    stopAudioPlayback();
                    setActiveQuestion(q); 
                    setGradingResult(null); 
                    setShowHints(false); 
                    setShowSample(false); 
                    setShowSampleTranslation(false); 
                    }}
                    className="w-full text-left bg-white p-5 rounded-2xl shadow-sm border border-slate-100 hover:border-indigo-300 hover:shadow-md transition-all group relative overflow-hidden"
                >
                    <div className="absolute top-0 right-0 w-16 h-16 bg-gradient-to-bl from-indigo-50 to-transparent rounded-bl-full -mr-4 -mt-4"></div>
                    
                    <div className="flex justify-between items-center mb-2 relative z-10">
                    <span className="text-[10px] font-bold text-indigo-500 uppercase tracking-widest bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100">{q.topic}</span>
                    <ChevronRightIcon className="w-4 h-4 text-slate-300 group-hover:text-indigo-400 transition-colors" />
                    </div>
                    <p className="font-bold text-slate-800 text-[15px] group-hover:text-indigo-700 transition-colors line-clamp-2 leading-snug mb-2 relative z-10">{q.question}</p>
                    <p className="text-xs text-slate-400 line-clamp-1 relative z-10">{q.questionZh}</p>
                </button>
                ))
            )}
          </div>
        </div>
      );
    }

    // 2. Grading Result View
    if (gradingResult) {
      return (
        <div className="p-5 pb-24 h-full overflow-y-auto max-w-lg mx-auto">
          <button onClick={() => setGradingResult(null)} className="text-xs font-bold text-slate-400 mb-4 flex items-center gap-1 hover:text-indigo-600 transition-colors">
            <ChevronDownIcon className="w-3 h-3 rotate-90" /> Retry / Back
          </button>
          
          <div className="bg-white rounded-3xl p-8 shadow-lg border border-slate-100 text-center mb-6 relative overflow-hidden">
             <div className="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500"></div>
             <div className="relative z-10 flex flex-col items-center">
                <div className={`flex items-center justify-center w-24 h-24 rounded-full text-4xl font-black mb-3 border-4 shadow-inner ${
                    gradingResult.score >= 7.0 ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : 
                    gradingResult.score >= 5.5 ? 'bg-indigo-50 text-indigo-600 border-indigo-100' :
                    'bg-orange-50 text-orange-600 border-orange-100'
                }`}>
                    {gradingResult.score}
                </div>
                <div className="flex items-center gap-2 text-slate-800 font-bold">
                    <TrophyIcon className="w-5 h-5 text-yellow-400" />
                    <span>Estimated Band</span>
                </div>
             </div>
          </div>
          
          <div className="space-y-6">
             {/* Audio Playback */}
             {gradingResult.audioBlob && (
                 <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2 block">Playback</span>
                    <audio controls src={URL.createObjectURL(gradingResult.audioBlob)} className="w-full h-8" />
                 </div>
             )}

             {/* Detailed Analysis */}
             <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 mb-4">
                    <SparklesIcon className="w-4 h-4 text-indigo-500" />
                    Speech Analysis
                </h3>
                <div className="text-lg leading-relaxed text-slate-700 flex flex-wrap gap-x-1 gap-y-1.5">
                    {gradingResult.transcriptSegments ? gradingResult.transcriptSegments.map((seg, i) => (
                        <span 
                            key={i} 
                            className={`px-1.5 rounded-md cursor-pointer transition-all border ${
                                seg.status === 'poor' ? 'bg-red-50 text-red-600 border-red-100' : 
                                seg.status === 'fair' ? 'bg-orange-50 text-orange-600 border-orange-100' : 
                                'border-transparent hover:bg-slate-50'
                            }`}
                            onClick={() => handleWordClick(seg.word, gradingResult.transcriptSegments.map(s => s.word).join(" "))}
                        >
                            {seg.word}
                        </span>
                    )) : (
                        <ClickableText text={gradingResult.transcript || ""} onWordClick={handleWordClick} />
                    )}
                </div>
                <div className="mt-4 flex gap-4 text-[10px] text-slate-400 font-medium">
                    <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-100 border border-red-200"></span> Needs Work</span>
                    <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-orange-100 border border-orange-200"></span> Fair</span>
                    <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-white border border-slate-200"></span> Good</span>
                </div>
             </div>

             {/* Suggestions (Chinese) */}
             <div className="bg-gradient-to-br from-blue-50 to-indigo-50 p-6 rounded-2xl border border-blue-100">
                <h3 className="flex items-center gap-2 text-sm font-bold text-indigo-700 mb-3">
                    <AcademicCapIcon className="w-4 h-4" />
                    Expert Feedback
                </h3>
                <p className="text-slate-700 text-sm leading-relaxed whitespace-pre-line font-medium">{gradingResult.suggestionsZh}</p>
             </div>

             <div className="grid grid-cols-2 gap-4">
                 <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-2">Fluency</span>
                    <p className="text-xs text-slate-600 leading-relaxed">{gradingResult.fluencyFeedback}</p>
                 </div>
                 <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-2">Vocabulary</span>
                    <p className="text-xs text-slate-600 leading-relaxed">{gradingResult.vocabularyFeedback}</p>
                 </div>
             </div>
          </div>
          
          <button onClick={() => { setActiveQuestion(null); stopAudioPlayback(); }} className="w-full mt-8 bg-slate-900 text-white py-4 rounded-xl font-bold shadow-lg shadow-slate-200 hover:shadow-xl hover:bg-slate-800 transition-all active:scale-95">
             Complete Session
          </button>
        </div>
      );
    }

    // 3. Active Question View (OPTIMIZED)
    return (
      <div className="h-full relative flex flex-col bg-slate-50 max-w-lg mx-auto overflow-hidden">
        {/* Sticky Header */}
        <div className="px-5 py-3 bg-slate-50/95 backdrop-blur-sm sticky top-0 z-20 flex items-center justify-between border-b border-slate-100/50">
           <button onClick={() => { setActiveQuestion(null); stopAudioPlayback(); }} className="text-xs font-bold text-slate-400 flex items-center gap-1 hover:text-indigo-600 transition-colors">
                <ChevronDownIcon className="w-3 h-3 rotate-90" /> Back to List
            </button>
           <span className="text-[10px] font-black text-indigo-200 uppercase tracking-widest">Practice Mode</span>
        </div>
        
        {/* Main Content Area - Scrollable with bottom padding to avoid overlap */}
        <div className="flex-1 overflow-y-auto no-scrollbar px-5 pt-4 pb-48 w-full scroll-smooth">
          <div className="w-full bg-white p-6 rounded-3xl shadow-sm border border-slate-100 relative overflow-hidden mb-6">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-indigo-400 to-purple-400"></div>
            <span className="inline-block px-3 py-1 bg-indigo-50 text-indigo-600 rounded-full text-[10px] font-bold tracking-widest uppercase mb-4">
              {activeQuestion!.topic}
            </span>
            <h2 className="text-2xl font-bold text-slate-900 leading-normal mb-4">
              {activeQuestion!.question}
            </h2>
            <p className="text-slate-500 text-sm font-medium leading-relaxed">{activeQuestion!.questionZh}</p>
            
            <button 
              onClick={() => {
                stopAudioPlayback();
                playTextToSpeech(activeQuestion!.question);
              }}
              className="inline-flex items-center gap-2 text-xs text-indigo-600 hover:text-indigo-800 font-bold mt-5 bg-indigo-50 px-4 py-2 rounded-full transition-colors"
            >
              <SpeakerWaveIcon className="w-4 h-4" /> Listen
            </button>
          </div>

          {/* Hints Section */}
          <div className="w-full bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden shrink-0 mb-4">
             <button onClick={() => setShowHints(!showHints)} className="w-full p-4 flex items-center justify-between bg-white text-slate-700 text-sm font-bold hover:bg-slate-50 transition-colors">
               <div className="flex items-center gap-2">
                 <LightBulbIcon className={`w-5 h-5 ${showHints ? 'text-yellow-400' : 'text-slate-300'}`} />
                 <span>Hints & Logic</span>
               </div>
               {showHints ? <ChevronUpIcon className="w-4 h-4 text-slate-400"/> : <ChevronDownIcon className="w-4 h-4 text-slate-400"/>}
             </button>
             {showHints && (
               <div className="p-5 pt-0 text-left text-sm space-y-4 bg-white animate-in slide-in-from-top-2">
                 <div className="h-px bg-slate-100 mb-4"></div>
                 <div>
                   <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-2">Keywords</span>
                   <div className="flex flex-wrap gap-2">
                     {activeQuestion!.keywords?.map(k => (
                       <span key={k} className="px-2.5 py-1 bg-yellow-50 text-yellow-700 border border-yellow-100 rounded-md text-xs font-medium">{k}</span>
                     ))}
                   </div>
                 </div>
                 <div>
                   <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-2">Structure Strategy</span>
                   <p className="text-slate-600 leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-100">{activeQuestion!.answerLogic}</p>
                 </div>
               </div>
             )}
          </div>

          {/* Sample Answer Section */}
          <div className="w-full bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden shrink-0">
             <button onClick={() => setShowSample(!showSample)} className="w-full p-4 flex items-center justify-between bg-white text-slate-700 text-sm font-bold hover:bg-slate-50 transition-colors">
                <div className="flex items-center gap-2">
                    <DocumentTextIcon className={`w-5 h-5 ${showSample ? 'text-indigo-500' : 'text-slate-300'}`} />
                    <span>Sample Answer</span>
                </div>
                {showSample ? <ChevronUpIcon className="w-4 h-4 text-slate-400"/> : <ChevronDownIcon className="w-4 h-4 text-slate-400"/>}
             </button>
             
             {showSample && activeQuestion!.sampleAnswerEn && (
               <div className="p-5 pt-0 text-left space-y-4 bg-white animate-in slide-in-from-top-2">
                 <div className="h-px bg-slate-100 mb-2"></div>
                 <div className="flex justify-between items-center pb-2">
                    <div className="flex items-center gap-2 bg-slate-50 p-1 rounded-lg">
                        <select 
                            value={samplePlaybackSpeed}
                            onChange={(e) => setSamplePlaybackSpeed(parseFloat(e.target.value))}
                            className="text-[10px] bg-transparent outline-none text-slate-600 font-bold pl-1"
                        >
                            <option value="0.75">0.75x</option>
                            <option value="1">1.0x</option>
                            <option value="1.25">1.25x</option>
                        </select>
                    </div>
                    <button 
                        onClick={async () => {
                            if (playingSample) {
                                stopAudioPlayback();
                            } else {
                                const sents = splitSentences(activeQuestion!.sampleAnswerEn || "");
                                playGaplessSequence(sents, samplePlaybackSpeed, true);
                            }
                        }}
                        disabled={isLoadingAudio && !playingSample}
                        className={`text-xs font-bold flex items-center gap-1.5 px-3 py-1.5 rounded-full transition-colors ${
                            playingSample 
                            ? 'bg-red-50 text-red-600 ring-2 ring-red-100 ring-opacity-50' 
                            : 'bg-indigo-50 text-indigo-600 hover:bg-indigo-100'
                        }`}
                        >
                        {isLoadingAudio && !playingSample ? <ArrowPathIcon className="w-3 h-3 animate-spin"/> :
                         playingSample ? <StopIcon className="w-3 h-3 animate-pulse"/> : <PlayIcon className="w-3 h-3"/>}
                        {playingSample ? "Stop" : "Play"}
                    </button>
                 </div>
                 
                 <div className="text-[15px] text-slate-700 leading-7 font-normal">
                    {splitSentences(activeQuestion!.sampleAnswerEn).map((s, i) => (
                      <span 
                        key={i} 
                        className={`transition-colors duration-200 rounded px-0.5 ${playingSample && playingSentenceIndex === i ? "bg-yellow-100 text-slate-900" : ""}`}
                      >
                         <ClickableText text={s} onWordClick={handleWordClick} className="inline"/>
                         {" "}
                      </span>
                    ))}
                 </div>
                 
                 <div className="pt-2">
                    <button 
                      onClick={() => setShowSampleTranslation(!showSampleTranslation)}
                      className="w-full text-xs text-center text-slate-400 hover:text-indigo-500 py-2 flex items-center justify-center gap-1 font-medium group"
                    >
                      <LanguageIcon className="w-3 h-3 group-hover:scale-110 transition-transform"/> 
                      {showSampleTranslation ? "Hide Translation" : "Show Translation"}
                    </button>
                    {showSampleTranslation && (
                      <p className="text-xs text-slate-500 mt-2 bg-slate-50 p-4 rounded-xl leading-relaxed border border-slate-100">{activeQuestion!.sampleAnswerZh}</p>
                    )}
                 </div>
               </div>
             )}
          </div>
        </div>

        {/* Recorder - Fixed Bottom Area with Fade */}
        <div className="absolute bottom-0 left-0 right-0 z-30 pointer-events-none flex flex-col items-center justify-end pb-24 pt-12 bg-gradient-to-t from-slate-50 via-slate-50/95 to-transparent">
             <div className="pointer-events-auto flex flex-col items-center gap-4 w-full max-w-xs">
                 {isGrading ? (
                   <div className="flex flex-col items-center animate-pulse py-4">
                     <div className="relative">
                        <div className="absolute inset-0 bg-indigo-200 rounded-full blur-xl opacity-50 animate-pulse"></div>
                        <SparklesIcon className="w-12 h-12 text-indigo-600 mb-3 animate-spin relative z-10" />
                     </div>
                     <p className="text-sm font-bold text-slate-500">AI is evaluating...</p>
                   </div>
                 ) : (
                    <>
                      <div className="relative group">
                        {/* Ring animation */}
                        {isRecording && <div className="absolute inset-0 rounded-full border-4 border-red-500/30 animate-ping"></div>}
                        
                        <button
                            onClick={isRecording ? stopRecording : startRecording}
                            className={`relative w-20 h-20 rounded-full flex items-center justify-center transition-all duration-300 shadow-2xl ${
                            isRecording 
                                ? 'bg-gradient-to-tr from-red-500 to-red-600 text-white scale-110 shadow-red-200' 
                                : 'bg-slate-900 text-white hover:scale-105 hover:bg-slate-800 shadow-slate-300'
                            }`}
                        >
                            {isRecording ? <StopIcon className="w-8 h-8" /> : <MicrophoneIcon className="w-8 h-8" />}
                        </button>
                      </div>
                      {isRecording ? (
                        <AudioVisualizer isRecording={isRecording} />
                      ) : (
                        <p className="text-xs font-bold text-slate-400 uppercase tracking-wider bg-white/50 px-3 py-1 rounded-full backdrop-blur-sm border border-slate-100">Tap to Speak</p>
                      )}
                    </>
                 )}
             </div>
        </div>
      </div>
    );
  };

  const renderHistory = () => (
    <div className="p-5 pb-24 h-full flex flex-col max-w-lg mx-auto">
      <div className="flex justify-between items-center mb-6">
         <h1 className="text-2xl font-extrabold text-slate-900">History</h1>
         <div className="bg-slate-100 p-1 rounded-xl flex text-xs font-bold shadow-inner">
           <button 
             onClick={() => setHistoryTab('practice')}
             className={`px-4 py-2 rounded-lg transition-all ${historyTab === 'practice' ? 'bg-white shadow text-indigo-600' : 'text-slate-400 hover:text-slate-600'}`}
           >
             Practice
           </button>
           <button 
             onClick={() => setHistoryTab('favorites')}
             className={`px-4 py-2 rounded-lg transition-all ${historyTab === 'favorites' ? 'bg-white shadow text-indigo-600' : 'text-slate-400 hover:text-slate-600'}`}
           >
             Favorites
           </button>
         </div>
      </div>

      {historyTab === 'practice' && (
        practiceHistory.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-300">
            <ClockIcon className="w-16 h-16 mb-4 opacity-50" />
            <p className="font-medium">No practice sessions yet.</p>
          </div>
        ) : (
          <div className="space-y-4 overflow-y-auto pb-4">
            {practiceHistory.map((item) => (
              <div key={item.id} className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex justify-between items-center cursor-pointer hover:border-indigo-200 hover:shadow-md transition-all group" onClick={() => { setGradingResult(item); setView('practice'); }}>
                <div>
                  <div className="flex items-center gap-2 mb-1">
                      <span className="text-[10px] font-bold text-slate-400 bg-slate-50 px-2 py-0.5 rounded-full">{new Date(item.date).toLocaleDateString()}</span>
                  </div>
                  <p className="font-bold text-slate-800 line-clamp-1 w-48 group-hover:text-indigo-600 transition-colors">{item.questionText}</p>
                </div>
                <div className="flex flex-col items-center justify-center bg-slate-50 w-12 h-12 rounded-xl border border-slate-100">
                  <span className={`text-lg font-black ${item.score >= 6 ? 'text-emerald-500' : 'text-orange-500'}`}>{item.score}</span>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {historyTab === 'favorites' && (
         <div className="space-y-4 overflow-y-auto pb-4">
            {savedArticles.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-slate-300 mt-20">
                 <StarIconOutline className="w-16 h-16 mb-4 opacity-50" />
                 <p className="font-medium">No favorites yet.</p>
              </div>
            ) : (
              savedArticles.map(article => (
                <div key={article.id} className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm transition-all hover:shadow-md">
                   <div className="flex justify-between items-start gap-4">
                      <div 
                        onClick={() => { setActiveArticleId(article.id); setView('featured'); }}
                        className="cursor-pointer flex-1"
                      >
                         <div className="flex gap-2 mb-2">
                            <span className="text-[10px] text-indigo-500 bg-indigo-50 px-2 py-0.5 rounded font-bold uppercase tracking-wider">{article.source}</span>
                            <span className="text-[10px] text-purple-500 bg-purple-50 px-2 py-0.5 rounded font-bold uppercase tracking-wider">{article.difficulty}</span>
                         </div>
                         <h3 className="font-bold text-slate-800 leading-snug hover:text-indigo-600 transition-colors">{article.title}</h3>
                      </div>
                      <button onClick={() => toggleFavorite(article)} className="text-amber-400 p-1 bg-amber-50 rounded-full">
                        <StarIcon className="w-5 h-5 drop-shadow-sm" />
                      </button>
                   </div>
                </div>
              ))
            )}
         </div>
      )}
    </div>
  );

  const renderVocab = () => {
    // REVIEW MODE OVERLAY
    if (isReviewing) {
        // SUMMARY VIEW
        if (showReviewSummary) {
            return (
                <div className="fixed inset-0 z-[100] bg-white flex flex-col items-center justify-center p-8 animate-in fade-in duration-300">
                     <div className="bg-indigo-50 p-6 rounded-full mb-6">
                        <CheckCircleIcon className="w-20 h-20 text-indigo-500" />
                     </div>
                     <h2 className="text-3xl font-black text-slate-900 mb-2">Session Complete!</h2>
                     <p className="text-slate-500 mb-8 font-medium">Here's how you performed</p>
                     
                     <div className="grid grid-cols-2 gap-4 w-full max-w-xs mb-8">
                        <div className="bg-emerald-50 p-4 rounded-2xl border border-emerald-100 flex flex-col items-center">
                            <span className="text-3xl font-black text-emerald-600">{sessionStats.learned}</span>
                            <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider">Mastered</span>
                        </div>
                        <div className="bg-orange-50 p-4 rounded-2xl border border-orange-100 flex flex-col items-center">
                            <span className="text-3xl font-black text-orange-600">{sessionStats.hard}</span>
                            <span className="text-xs font-bold text-orange-400 uppercase tracking-wider">Needs Work</span>
                        </div>
                     </div>

                     <button 
                        onClick={() => setIsReviewing(false)}
                        className="w-full max-w-xs bg-slate-900 text-white py-4 rounded-2xl font-bold shadow-xl shadow-slate-200 hover:scale-105 transition-transform"
                     >
                        Back to Vocabulary
                     </button>
                </div>
            )
        }

        // ACTIVE CARD VIEW
        if (reviewQueue.length > 0) {
            const word = reviewQueue[currentReviewIndex];
            const progress = Math.round((currentReviewIndex / reviewQueue.length) * 100);

            return (
                <div className="fixed inset-0 z-[100] bg-slate-50 flex flex-col h-[100dvh] animate-in slide-in-from-bottom-5 duration-300">
                    {/* Fixed Header */}
                    <div className="bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10 shadow-sm shrink-0">
                        <button onClick={() => setIsReviewing(false)} className="text-slate-400 hover:text-slate-600">
                            <XMarkIcon className="w-6 h-6" />
                        </button>
                        <div className="flex-1 mx-4">
                            <div className="flex justify-between text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">
                                <span>Review Progress</span>
                                <span>{currentReviewIndex + 1}/{reviewQueue.length}</span>
                            </div>
                            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                                <div className="h-full bg-indigo-500 transition-all duration-300" style={{ width: `${progress}%` }}></div>
                            </div>
                        </div>
                    </div>

                    {/* Scrollable Content Area */}
                    <div className="flex-1 overflow-y-auto p-5 pb-8 flex flex-col items-center justify-start sm:justify-center w-full">
                        <div 
                            onClick={() => !isReviewCardFlipped && setIsReviewCardFlipped(true)}
                            className={`w-full max-w-md bg-white rounded-3xl shadow-xl border border-slate-200 p-8 flex flex-col items-center transition-all duration-300 ${isReviewCardFlipped ? 'min-h-[400px]' : 'h-80 justify-center'}`}
                        >
                            {/* Front of Card */}
                            <div className="text-center space-y-4 mb-4 w-full shrink-0">
                                <h2 className="text-3xl font-black text-slate-900 capitalize tracking-tight break-words">{word.word}</h2>
                                <button 
                                    onClick={(e) => { e.stopPropagation(); playTextToSpeech(word.word); }}
                                    className="inline-flex items-center gap-2 text-indigo-500 bg-indigo-50 px-4 py-1.5 rounded-full text-sm font-bold hover:bg-indigo-100 transition-colors"
                                >
                                    <SpeakerWaveIcon className="w-4 h-4" />
                                    /{word.pronunciation}/
                                </button>
                            </div>

                            {/* Back of Card (Details) - Scrollable if content is long */}
                            {isReviewCardFlipped ? (
                                <div className="w-full pt-6 border-t border-slate-100 animate-in fade-in slide-in-from-bottom-2 duration-300 space-y-5 text-left overflow-y-auto max-h-[60vh]">
                                    <div>
                                        <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Meaning</h4>
                                        <p className="text-lg text-slate-800 font-medium leading-relaxed">{word.definition}</p>
                                        <p className="text-slate-500 mt-1">{word.definitionZh}</p>
                                    </div>
                                    <div className="bg-slate-50 p-5 rounded-2xl border border-slate-100">
                                        <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Context</h4>
                                        <p className="text-slate-600 italic text-base leading-relaxed">"{word.exampleSentence}"</p>
                                    </div>
                                </div>
                            ) : (
                                <div className="animate-pulse flex flex-col items-center justify-center text-slate-300 mt-4">
                                    <span className="text-xs font-bold uppercase tracking-widest">Tap to reveal</span>
                                    <ChevronDownIcon className="w-5 h-5 mt-2 animate-bounce" />
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Fixed Bottom Controls with Safe Area Padding */}
                    <div className="bg-white border-t border-slate-200 p-5 pb-8 shrink-0 z-20 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
                        <div className="max-w-md mx-auto h-16">
                        {isReviewCardFlipped ? (
                            <div className="grid grid-cols-4 gap-3 h-full">
                                <button onClick={() => handleReviewAction('again')} className="group flex flex-col items-center justify-center bg-red-50 border border-red-100 text-red-600 rounded-2xl hover:bg-red-100 transition-all font-bold text-[10px] uppercase tracking-wider active:scale-95">
                                    <FaceFrownIcon className="w-6 h-6 mb-1"/> 
                                    Again
                                </button>
                                <button onClick={() => handleReviewAction('hard')} className="group flex flex-col items-center justify-center bg-orange-50 border border-orange-100 text-orange-600 rounded-2xl hover:bg-orange-100 transition-all font-bold text-[10px] uppercase tracking-wider active:scale-95">
                                    <span className="text-xl leading-none mb-1">😬</span> 
                                    Hard
                                </button>
                                <button onClick={() => handleReviewAction('good')} className="group flex flex-col items-center justify-center bg-blue-50 border border-blue-100 text-blue-600 rounded-2xl hover:bg-blue-100 transition-all font-bold text-[10px] uppercase tracking-wider active:scale-95">
                                    <FaceSmileIcon className="w-6 h-6 mb-1"/> 
                                    Good
                                </button>
                                <button onClick={() => handleReviewAction('easy')} className="group flex flex-col items-center justify-center bg-emerald-50 border border-emerald-100 text-emerald-600 rounded-2xl hover:bg-emerald-100 transition-all font-bold text-[10px] uppercase tracking-wider active:scale-95">
                                    <CheckCircleIcon className="w-6 h-6 mb-1"/> 
                                    Easy
                                </button>
                            </div>
                        ) : (
                            <button 
                                onClick={() => setIsReviewCardFlipped(true)}
                                className="w-full h-full bg-slate-900 text-white rounded-2xl font-bold text-sm uppercase tracking-widest shadow-lg hover:bg-slate-800 transition-all active:scale-95"
                            >
                                Show Answer
                            </button>
                        )}
                        </div>
                    </div>
                </div>
            );
        }
    }

    // LIST VIEW
    return (
      <div className="p-5 pb-24 max-w-lg mx-auto flex flex-col h-full">
        {/* Header */}
        <div className="flex justify-between items-center mb-6 shrink-0">
            <h1 className="text-2xl font-extrabold text-slate-900">Vocabulary</h1>
            <div className="flex gap-2">
                {vocabList.length > 0 && (
                    <>
                    {!isSelectionMode ? (
                        <>
                             <button 
                                onClick={toggleSelectionMode}
                                className="bg-slate-100 text-slate-500 px-3 py-2 rounded-xl hover:bg-slate-200 transition-colors"
                             >
                                <Square2StackIcon className="w-5 h-5" />
                             </button>
                             <button 
                                onClick={startReviewSession}
                                className="bg-indigo-600 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-md shadow-indigo-200 hover:bg-indigo-700 flex items-center gap-2"
                            >
                                <ArrowPathRoundedSquareIcon className="w-4 h-4" />
                                Review
                            </button>
                        </>
                    ) : (
                        <>
                            <button 
                                onClick={deleteSelectedWords}
                                disabled={selectedVocabIds.size === 0}
                                className="bg-red-50 text-red-600 px-4 py-2 rounded-xl text-xs font-bold border border-red-100 hover:bg-red-100 disabled:opacity-50 flex items-center gap-2"
                            >
                                <TrashIcon className="w-4 h-4" />
                                Delete ({selectedVocabIds.size})
                            </button>
                            <button 
                                onClick={toggleSelectionMode}
                                className="text-slate-400 font-bold text-xs px-3 hover:text-slate-600"
                            >
                                Cancel
                            </button>
                        </>
                    )}
                    </>
                )}
            </div>
        </div>
        
        {vocabList.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-300">
            <BookOpenIcon className="w-16 h-16 mb-4 opacity-50" />
            <p className="font-medium">Notebook empty.</p>
            <p className="text-sm mt-2">Click any word in an article to add it here.</p>
          </div>
        ) : (
          <div className="grid gap-4 pb-8">
            {vocabList.map((word) => (
              <div 
                key={word.id} 
                onClick={() => isSelectionMode && toggleWordSelection(word.id)}
                className={`bg-white p-4 rounded-2xl border shadow-sm transition-all relative group overflow-hidden cursor-pointer ${
                    isSelectionMode && selectedVocabIds.has(word.id) ? 'border-indigo-500 ring-1 ring-indigo-500 bg-indigo-50/10' : 'border-slate-100 hover:border-slate-200 hover:shadow-md'
                }`}
              >
                {/* Mastery Bar */}
                <div className={`absolute left-0 top-0 bottom-0 w-1.5 ${
                    !word.masteryLevel ? 'bg-slate-100' :
                    word.masteryLevel === 1 ? 'bg-red-400' :
                    word.masteryLevel === 2 ? 'bg-orange-400' :
                    word.masteryLevel === 3 ? 'bg-blue-400' :
                    'bg-emerald-400'
                }`}></div>

                <div className="flex items-start gap-3 pl-3">
                    {/* Checkbox for Selection Mode */}
                    {isSelectionMode && (
                        <div className={`mt-1.5 w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${selectedVocabIds.has(word.id) ? 'bg-indigo-500 border-indigo-500' : 'border-slate-300 bg-white'}`}>
                            {selectedVocabIds.has(word.id) && <CheckIcon className="w-3.5 h-3.5 text-white" />}
                        </div>
                    )}

                    <div className="flex-1 min-w-0">
                        <div className="flex justify-between items-start mb-1">
                            <div>
                                <h3 className="text-base font-bold text-slate-900 capitalize leading-none truncate pr-2 break-all">{word.word}</h3>
                                <div className="flex items-center gap-2 mt-1">
                                    <span className="text-xs font-mono text-slate-400">/{word.pronunciation}/</span>
                                    {word.masteryLevel ? (
                                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                            word.masteryLevel === 4 ? 'bg-emerald-100 text-emerald-700' : 
                                            word.masteryLevel === 3 ? 'bg-blue-100 text-blue-700' :
                                            word.masteryLevel === 2 ? 'bg-orange-100 text-orange-700' :
                                            'bg-red-100 text-red-700'
                                        }`}>
                                            Lv.{word.masteryLevel}
                                        </span>
                                    ) : null}
                                </div>
                            </div>
                            
                            {!isSelectionMode && (
                                <div className="flex items-center gap-1 shrink-0">
                                    <button 
                                        onClick={(e) => { e.stopPropagation(); playTextToSpeech(word.word); }}
                                        className="text-slate-400 hover:text-indigo-500 p-2 rounded-lg transition-colors"
                                    >
                                        <SpeakerWaveIcon className="w-5 h-5" />
                                    </button>
                                    <button 
                                        onClick={(e) => deleteVocabWord(word.id, e)}
                                        className="text-slate-300 hover:text-red-500 p-2 transition-colors"
                                    >
                                        <TrashIcon className="w-5 h-5" />
                                    </button>
                                </div>
                            )}
                        </div>
                        <p className="text-slate-600 text-sm leading-snug line-clamp-2 mt-2">{word.definition}</p>
                        {/* Added Chinese definition to list view */}
                        <p className="text-slate-400 text-xs leading-snug line-clamp-1 mt-0.5">{word.definitionZh}</p>
                    </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="h-full bg-slate-50 flex flex-col font-sans text-slate-900 selection:bg-indigo-100 selection:text-indigo-900">
      <main className="flex-1 overflow-y-auto no-scrollbar scroll-smooth">
        {view === 'featured' && renderFeatured()}
        {view === 'practice' && renderPractice()}
        {view === 'history' && renderHistory()}
        {view === 'vocab' && renderVocab()}
      </main>
      
      <Navigation current={view} onChange={handleViewChange} />
      
      {isLookingUp || modalWord ? (
        <WordModal 
          wordData={modalWord} 
          isLoading={isLookingUp} 
          onClose={() => setModalWord(null)} 
          onSave={saveToVocab} 
        />
      ) : null}
    </div>
  );
};

export default App;
