import type { ScreenName } from '../../core/types';
import type { Screen } from '../App';
import { LoadingScreen } from './LoadingScreen';
import { HomeScreen } from './HomeScreen';
import { SongSelectScreen } from './SongSelectScreen';
import { GameScreen } from './GameScreen';
import { ResultScreen } from './ResultScreen';
import { CollectionScreen } from './CollectionScreen';
import { ChallengesScreen } from './ChallengesScreen';
import { ProfileScreen } from './ProfileScreen';
import { SettingsScreen } from './SettingsScreen';

export function createScreen(name: ScreenName): Screen {
  switch (name) {
    case 'loading': return new LoadingScreen();
    case 'home': return new HomeScreen();
    case 'songs': return new SongSelectScreen();
    case 'game': return new GameScreen();
    case 'result': return new ResultScreen();
    case 'collection': return new CollectionScreen();
    case 'challenges': return new ChallengesScreen();
    case 'profile': return new ProfileScreen();
    case 'settings': return new SettingsScreen();
    default: return new HomeScreen();
  }
}
