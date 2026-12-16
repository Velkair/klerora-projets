// Modèle de données Klerora - Projets (étape 1 : projets et tâches)

export type Priority = 'basse' | 'normale' | 'haute';

export type ProjectStatus = 'a_commencer' | 'en_cours' | 'en_attente' | 'termine' | 'archive';

export type TaskStatus = 'a_faire' | 'en_cours' | 'termine';

export type Recurrence = 'aucune' | 'quotidienne' | 'hebdomadaire' | 'mensuelle';

/** Champs communs à toutes les lignes (prévus pour la future synchronisation). */
export interface Base {
  id: string;
  createdAt: string; // ISO
  updatedAt: string; // ISO
  deletedAt?: string | null;
}

export interface Project extends Base {
  name: string;
  description: string;
  category: string;
  cover?: string | null; // image compressée (data URL)
  photos: string[];
  deadline?: string | null; // AAAA-MM-JJ
  priority: Priority;
  status: ProjectStatus;
  budgetPlanned?: number | null; // en centimes
  budgetActual?: number | null; // en centimes
  progressMode: 'auto' | 'manuel';
  manualProgress: number; // 0..100
  notes: string;
}

export interface Task extends Base {
  title: string;
  description: string;
  projectId?: string | null;
  parentId?: string | null; // sous-tâche
  due?: string | null; // AAAA-MM-JJ
  time?: string | null; // HH:MM
  priority: Priority;
  category: string;
  recurrence: Recurrence;
  status: TaskStatus;
  completedAt?: string | null;
  weight: number; // poids dans la progression du projet
}

export interface HistoryEntry {
  id: string;
  projectId: string;
  at: string;
  text: string;
}

export type HomeModule = 'today' | 'deadlines' | 'projects' | 'quick';

export interface Settings {
  id: 'settings';
  firstName: string;
  theme: 'auto' | 'clair' | 'sombre';
  homeModules: { key: HomeModule; visible: boolean }[];
  projectCategories: string[];
  taskCategories: string[];
  /** Date de dernière modification des réglages partagés (catégories). */
  sharedUpdatedAt?: string;
}

export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  a_commencer: 'À commencer',
  en_cours: 'En cours',
  en_attente: 'En attente',
  termine: 'Terminé',
  archive: 'Archivé',
};

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  a_faire: 'À faire',
  en_cours: 'En cours',
  termine: 'Terminée',
};

export const PRIORITY_LABEL: Record<Priority, string> = {
  basse: 'Basse',
  normale: 'Normale',
  haute: 'Haute',
};

export const RECURRENCE_LABEL: Record<Recurrence, string> = {
  aucune: 'Aucune',
  quotidienne: 'Chaque jour',
  hebdomadaire: 'Chaque semaine',
  mensuelle: 'Chaque mois',
};

export const HOME_MODULE_LABEL: Record<HomeModule, string> = {
  today: 'Tâches du jour',
  deadlines: 'Prochaines échéances',
  projects: 'Projets en cours',
  quick: 'Accès rapide',
};

export const DEFAULT_SETTINGS: Settings = {
  id: 'settings',
  firstName: '',
  theme: 'auto',
  homeModules: [
    { key: 'today', visible: true },
    { key: 'deadlines', visible: true },
    { key: 'projects', visible: true },
    { key: 'quick', visible: true },
  ],
  projectCategories: ['Logement', 'Personnel', 'Achat important', 'Événement', 'Objectif long terme'],
  taskCategories: ['Maison', 'Administratif', 'Personnel', 'Courses', 'Travail'],
};
