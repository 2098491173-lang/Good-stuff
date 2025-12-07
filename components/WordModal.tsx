
import React from 'react';
import { VocabWord } from '../types';
import { PlusIcon, XMarkIcon, SpeakerWaveIcon } from '@heroicons/react/24/solid';
import { playTextToSpeech } from '../services/geminiService';

interface WordModalProps {
  wordData: Partial<VocabWord> | null;
  isLoading: boolean;
  onClose: () => void;
  onSave: () => void;
}

export const WordModal: React.FC<WordModalProps> = ({ wordData, isLoading, onClose, onSave }) => {
  if (!wordData && !isLoading) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl w-full max-w-sm p-6 shadow-2xl relative animate-in fade-in zoom-in duration-200">
        <button onClick={onClose} className="absolute top-4 right-4 text-gray-400 hover:text-gray-600">
          <XMarkIcon className="w-6 h-6" />
        </button>

        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-8">
            <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-4"></div>
            <p className="text-gray-500 text-sm">Consulting AI Dictionary...</p>
          </div>
        ) : (
          wordData && (
            <div>
              <div className="flex items-end gap-3 mb-2">
                <h3 className="text-2xl font-bold text-gray-900 capitalize">{wordData.word}</h3>
                <span className="text-gray-500 font-mono text-sm mb-1">/{wordData.pronunciation}/</span>
                <button 
                  onClick={() => playTextToSpeech(wordData.word || "")}
                  className="mb-1 text-blue-500 hover:text-blue-700"
                >
                  <SpeakerWaveIcon className="w-5 h-5" />
                </button>
              </div>
              
              <div className="mb-4 space-y-2">
                <div>
                  <h4 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Definition (EN)</h4>
                  <p className="text-gray-800 leading-snug">{wordData.definition}</p>
                </div>
                {wordData.definitionZh && (
                  <div>
                    <h4 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Definition (ZH)</h4>
                    <p className="text-gray-800 leading-snug">{wordData.definitionZh}</p>
                  </div>
                )}
              </div>

              <div className="mb-6 bg-gray-50 p-3 rounded-lg border border-gray-100">
                <h4 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Example</h4>
                <p className="text-gray-600 italic text-sm">"{wordData.exampleSentence}"</p>
              </div>

              <button
                onClick={onSave}
                className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-medium py-3 rounded-xl transition-colors"
              >
                <PlusIcon className="w-5 h-5" />
                Add to Vocabulary
              </button>
            </div>
          )
        )}
      </div>
    </div>
  );
};
