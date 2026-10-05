'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Mic, MicOff, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { usePreferences } from '@/contexts/PreferencesContext';
import { toast } from 'sonner';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  results: ArrayLike<SpeechRecognitionResultLike>;
  resultIndex: number;
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  }
}

const BASE_COMMANDS = [
  'abrir dashboard',
  'abrir medicamentos',
  'abrir calendário',
  'abrir histórico',
  'abrir relatórios',
  'abrir configurações',
  'novo medicamento',
];

const ADVANCED_COMMANDS = ['voltar', 'rolar para baixo', 'rolar para cima'];

export function VoiceCommandAssistant() {
  const router = useRouter();
  const pathname = usePathname();
  const { preferences } = usePreferences();
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [lastTranscript, setLastTranscript] = useState('');
  const [announcement, setAnnouncement] = useState('');

  const commands = useMemo(
    () =>
      preferences.voiceCommands === 'advanced'
        ? [...BASE_COMMANDS, ...ADVANCED_COMMANDS]
        : BASE_COMMANDS,
    [preferences.voiceCommands]
  );

  useEffect(() => {
    const RecognitionCtor =
      typeof window !== 'undefined'
        ? window.SpeechRecognition || window.webkitSpeechRecognition
        : undefined;

    if (!RecognitionCtor) {
      setSupported(false);
      return;
    }

    const recognition = new RecognitionCtor();
    recognition.lang = 'pt-BR';
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onstart = () => {
      setListening(true);
      setAnnouncement('Escuta por voz iniciada.');
    };

    recognition.onend = () => {
      setListening(false);
      setAnnouncement((current) => current || 'Escuta por voz finalizada.');
    };

    recognition.onerror = (event) => {
      setListening(false);
      setAnnouncement('Não foi possível entender o comando de voz.');
      toast.error('Não foi possível entender o comando de voz.');
      if (event?.error) {
        setLastTranscript(`Erro: ${event.error}`);
      }
    };

    recognition.onresult = (event) => {
      const result = event.results[event.resultIndex];
      const transcript = result?.[0]?.transcript?.trim().toLowerCase() || '';
      setLastTranscript(transcript);
      handleCommand(transcript);
    };

    recognitionRef.current = recognition;
    setSupported(true);

    return () => recognition.stop();
  }, [router, pathname, preferences.voiceCommands]);

  useEffect(() => {
    if (preferences.voiceCommands === 'off' && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
    }
  }, [preferences.voiceCommands]);

  const handleCommand = (transcript: string) => {
    const normalized = transcript
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();

    const navigateTo = (path: string, label: string) => {
      router.push(path);
      setAnnouncement(`Abrindo ${label}.`);
      toast.success(`Abrindo ${label}`);
    };

    if (!normalized) {
      setAnnouncement('Nenhum comando identificado.');
      return;
    }

    if (normalized.includes('dashboard') || normalized.includes('inicio')) {
      navigateTo('/', 'dashboard');
      return;
    }

    if (normalized.includes('medicamento')) {
      if (normalized.includes('novo') || normalized.includes('adicionar') || normalized.includes('cadastro')) {
        window.sessionStorage.setItem('medication:create-requested', 'true');
        router.push('/medicamentos');
        window.dispatchEvent(new CustomEvent('medication:create-requested'));
        setAnnouncement('Abrindo o cadastro de novo medicamento.');
        toast.success('Abrindo cadastro de medicamento');
        return;
      }

      navigateTo('/medicamentos', 'módulo de medicamentos');
      return;
    }

    if (normalized.includes('calendario')) {
      navigateTo('/calendario', 'calendário');
      return;
    }

    if (normalized.includes('historico')) {
      navigateTo('/historico', 'histórico');
      return;
    }

    if (normalized.includes('relatorio')) {
      navigateTo('/relatorios', 'relatórios');
      return;
    }

    if (normalized.includes('configuracao') || normalized.includes('configuracoes')) {
      navigateTo('/config', 'configurações');
      return;
    }

    if (preferences.voiceCommands === 'advanced' && normalized.includes('voltar')) {
      router.back();
      setAnnouncement('Voltando para a página anterior.');
      return;
    }

    if (preferences.voiceCommands === 'advanced' && normalized.includes('rolar para baixo')) {
      window.scrollBy({ top: 500, behavior: 'smooth' });
      setAnnouncement('Rolando a página para baixo.');
      return;
    }

    if (preferences.voiceCommands === 'advanced' && normalized.includes('rolar para cima')) {
      window.scrollBy({ top: -500, behavior: 'smooth' });
      setAnnouncement('Rolando a página para cima.');
      return;
    }

    setAnnouncement('Comando não reconhecido.');
    toast.error('Comando de voz não reconhecido.');
  };

  const toggleListening = () => {
    if (!supported || !recognitionRef.current) {
      toast.error('Seu navegador não oferece suporte a comandos de voz.');
      return;
    }

    if (listening) {
      recognitionRef.current.stop();
      return;
    }

    setAnnouncement('');
    recognitionRef.current.start();
  };

  if (preferences.voiceCommands === 'off') {
    return null;
  }

  return (
    <Card className="fixed bottom-4 left-4 z-40 w-[320px] shadow-lg">
      <CardContent className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Volume2 className="h-4 w-4 text-primary" />
              <p className="text-sm font-semibold">Comando de voz</p>
            </div>
            <p className="text-xs text-muted-foreground">
              Página atual: {pathname === '/' ? 'dashboard' : pathname.replace('/', '')}
            </p>
          </div>
          <Badge variant={supported ? 'secondary' : 'destructive'}>
            {supported ? 'Compatível' : 'Indisponível'}
          </Badge>
        </div>

        <div className="rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">Comandos disponíveis</p>
          <p>{commands.join(' • ')}</p>
        </div>

        <Button
          type="button"
          className="w-full gap-2"
          variant={listening ? 'destructive' : 'default'}
          onClick={toggleListening}
          aria-pressed={listening}
          aria-describedby="voice-command-status"
        >
          {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          {listening ? 'Parar escuta' : 'Ouvir comando'}
        </Button>

        <div id="voice-command-status" className="space-y-1 text-xs">
          <p className="font-medium text-foreground">{listening ? 'Escutando...' : 'Pronto para ouvir'}</p>
          {lastTranscript && <p className="text-muted-foreground">Último comando: "{lastTranscript}"</p>}
        </div>

        <div aria-live="polite" className="sr-only">
          {announcement}
        </div>
      </CardContent>
    </Card>
  );
}
