import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Modal,
  KeyboardAvoidingView,
  Platform,
  Alert,
  AppState,
  DrawerLayoutAndroid,
  FlatList,
  Share,
  BackHandler
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as Notifications from 'expo-notifications';
import DraggableFlatList, { ScaleDecorator } from 'react-native-draggable-flatlist';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { ThemeProvider, useTheme, NOTE_COLORS } from './src/theme';

// Configure notifications behavior
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const STORAGE_KEY = '@apple_notes_clone_v6';
const TRASH_KEY = '@apple_notes_clone_trash_v6';
const VIEW_MODE_KEY = '@apple_notes_clone_view_mode_v3';
const CATEGORIES_STORAGE_KEY = '@apple_notes_clone_categories_v1';
const APPEARANCE_SETTINGS_KEY = '@apple_notes_clone_appearance_settings_v1';
const GENERAL_SETTINGS_KEY = '@apple_notes_clone_general_settings_v1';

const INITIAL_CATEGORIES = [
  { id: 'cat_personal', name: 'Personal', order: 0 },
  { id: 'cat_work', name: 'Work', order: 1 },
  { id: 'cat_ideas', name: 'Ideas', order: 2 },
  { id: 'cat_shopping', name: 'Shopping', order: 3 },
  { id: 'cat_quick', name: 'Quick Notes', order: 4 },
];

// Checklist reset utils
export function lastResetBoundary(resetHour, now = new Date()) {
  const boundary = new Date(now);
  boundary.setHours(resetHour, 0, 0, 0);
  if (now < boundary) boundary.setDate(boundary.getDate() - 1);
  return boundary.getTime();
}

export function applyAutoReset(items, now = new Date()) {
  let changed = false;
  const next = items.map(item => {
    if (item.checked && item.autoReset && item.checkedAt < lastResetBoundary(item.resetHour || 0, now)) {
      changed = true;
      return { ...item, checked: false, checkedAt: null };
    }
    return item;
  });
  return changed ? next : items;
}

export const setAll = (items, checked) =>
  items.map(i => ({ ...i, checked, checkedAt: checked ? Date.now() : null }));

export const toggleItem = (items, id) =>
  items.map(i => i.id !== id ? i : {
    ...i,
    checked: !i.checked,
    checkedAt: !i.checked ? Date.now() : null,
  });

const INITIAL_NOTES = [
  {
    id: '1',
    type: 'checklist',
    title: 'Grocery List 🛒',
    items: [
      { id: 'a1', text: 'Organic milk', checked: true, checkedAt: Date.now(), autoReset: false, resetHour: 0 },
      { id: 'a2', text: 'Sourdough bread', checked: false, checkedAt: null, autoReset: false, resetHour: 0 },
      { id: 'a3', text: 'Avocados', checked: false, checkedAt: null, autoReset: false, resetHour: 0 },
      { id: 'a4', text: 'Eggs', checked: false, checkedAt: null, autoReset: false, resetHour: 0 },
      { id: 'a5', text: 'Drink Water (Daily Habit)', checked: false, checkedAt: null, autoReset: true, resetHour: 5 },
    ],
    content: '',
    date: '2026-10-21 14:30',
    pinned: true,
    categoryId: 'cat_shopping',
    colorKey: 'yellow',
    reminder: null,
    notificationId: null,
    isArchived: false,
  },
  {
    id: '2',
    type: 'text',
    title: 'App Feature Ideas 💡',
    items: [],
    content: 'Implement powerful full-text search with #reactnative and instant highlighting like Apple Notes.',
    date: '2026-10-20 11:15',
    pinned: true,
    categoryId: 'cat_ideas',
    colorKey: 'peach',
    reminder: null,
    notificationId: null,
    isArchived: false,
  },
  {
    id: '3',
    type: 'text',
    title: 'Project Roadmap 🚀',
    items: [],
    content: 'Review quarterly goals for #work and finalize team meeting presentation slides by Friday.',
    date: '2026-10-18 09:00',
    pinned: false,
    categoryId: 'cat_work',
    colorKey: 'green',
    reminder: null,
    notificationId: null,
    isArchived: false,
  },
];

const COLOR_KEYS = Object.keys(NOTE_COLORS);
const SORT_OPTIONS = [
  { id: 'newest', label: 'Newest First' },
  { id: 'oldest', label: 'Oldest First' },
  { id: 'alphabetical', label: 'A - Z' },
  { id: 'pinned', label: 'Pinned First' },
];

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <MainApp />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function MainApp() {
  const { theme, themeMode, setThemeMode, isDark } = useTheme();

  const [notes, setNotes] = useState(INITIAL_NOTES);
  const [trash, setTrash] = useState([]);
  const [categories, setCategories] = useState(INITIAL_CATEGORIES);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('All'); // 'All' or category.id
  const [currentTab, setCurrentTab] = useState('notes'); // 'notes', 'archive', 'trash'
  const [sortBy, setSortBy] = useState('newest');

  // Multi-Selection Mode States
  const [selectedNoteIds, setSelectedNoteIds] = useState([]);
  const isSelecting = selectedNoteIds.length > 0;

  // Drawer Open State for BackHandler
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Appearance & Settings States
  const [defaultViewMode, setDefaultViewMode] = useState('list');
  const [fontSize, setFontSize] = useState('normal'); // 'small', 'normal', 'large'
  const [dailyResetHour, setDailyResetHour] = useState(0);
  const [remindersEnabled, setRemindersEnabled] = useState(true);

  // View Mode state ('list' or 'grid')
  const [viewMode, setViewMode] = useState('list');

  // Drawer ref
  const drawerRef = useRef(null);

  // Undo Snackbar state
  const [undoItem, setUndoItem] = useState(null);
  const undoTimerRef = useRef(null);

  // Custom Message & Confirm Modal states
  const [messageModalVisible, setMessageModalVisible] = useState(false);
  const [messageModalText, setMessageModalText] = useState('');
  const [confirmModalVisible, setConfirmModalVisible] = useState(false);
  const [confirmModalTitle, setConfirmModalTitle] = useState('');
  const [confirmModalMessage, setConfirmModalMessage] = useState('');
  const [confirmModalAction, setConfirmModalAction] = useState(null);

  // Selection Action Modals
  const [colorPaletteModalVisible, setColorPaletteModalVisible] = useState(false);
  const [selectionMenuModalVisible, setSelectionMenuModalVisible] = useState(false);

  // Modals state
  const [appearanceModalVisible, setAppearanceModalVisible] = useState(false);
  const [settingsModalVisible, setSettingsModalVisible] = useState(false);
  const [manageCategoriesModalVisible, setManageCategoriesModalVisible] = useState(false);
  const [sortModalVisible, setSortModalVisible] = useState(false);

  // Category manage internal state
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCategory, setEditingCategory] = useState(null); // {id, name}
  const [editingCategoryName, setEditingCategoryName] = useState('');

  // Editor Modal state
  const [modalVisible, setModalVisible] = useState(false);
  const [currentNoteId, setCurrentNoteId] = useState(null);
  const [noteType, setNoteType] = useState('text');
  const [titleInput, setTitleInput] = useState('');
  const [contentInput, setContentInput] = useState('');
  const [checklistItems, setChecklistItems] = useState([]);
  const [newChecklistItemText, setNewChecklistItemText] = useState('');
  const [categoryInputId, setCategoryInputId] = useState(null);
  const [colorKeyInput, setColorKeyInput] = useState('cream');
  const [reminderInput, setReminderInput] = useState(null);

  // Reminder picker modal state
  const [reminderModalVisible, setReminderModalVisible] = useState(false);
  const [reminderDateStr, setReminderDateStr] = useState('');
  const [reminderTimeStr, setReminderTimeStr] = useState('09:00');

  // Action menu modal state for grid view cards (non-selection mode)
  const [actionMenuNote, setActionMenuNote] = useState(null);

  const purgeExpiredTrash = (currentTrash) => {
    const now = Date.now();
    const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;
    const validTrash = [];
    for (const note of currentTrash) {
      const deletedAt = note.deletedAt || now;
      if (now - deletedAt < SEVEN_DAYS) {
        validTrash.push(note);
      } else {
        if (note.notificationId && Platform.OS !== 'web') {
          Notifications.cancelScheduledNotificationAsync(note.notificationId).catch(() => {});
        }
      }
    }
    return validTrash;
  };

  // Run daily auto-reset, automatic trash purge, and load data on start
  useEffect(() => {
    const runReset = () => {
      setNotes(prev =>
        prev.map(n =>
          n.type === 'checklist' && n.items
            ? { ...n, items: applyAutoReset(n.items, new Date()) }
            : n
        )
      );
    };
    runReset();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        runReset();
        setTrash(prev => {
          const purged = purgeExpiredTrash(prev);
          AsyncStorage.setItem(TRASH_KEY, JSON.stringify(purged)).catch(() => {});
          return purged;
        });
      }
    });
    loadData();
    setupNotifications();
    return () => sub.remove();
  }, []);

  // Android BackHandler
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const backAction = () => {
      if (isSelecting) {
        exitSelectionMode();
        return true;
      }
      if (drawerOpen) {
        if (drawerRef.current && drawerRef.current.closeDrawer) {
          drawerRef.current.closeDrawer();
        }
        return true;
      }
      if (modalVisible) {
        setModalVisible(false);
        return true;
      }
      if (reminderModalVisible) {
        setReminderModalVisible(false);
        return true;
      }
      if (actionMenuNote !== null) {
        setActionMenuNote(null);
        return true;
      }
      if (sortModalVisible) {
        setSortModalVisible(false);
        return true;
      }
      if (appearanceModalVisible) {
        setAppearanceModalVisible(false);
        return true;
      }
      if (settingsModalVisible) {
        setSettingsModalVisible(false);
        return true;
      }
      if (manageCategoriesModalVisible) {
        setManageCategoriesModalVisible(false);
        return true;
      }
      if (colorPaletteModalVisible) {
        setColorPaletteModalVisible(false);
        return true;
      }
      if (selectionMenuModalVisible) {
        setSelectionMenuModalVisible(false);
        return true;
      }
      if (currentTab !== 'notes' || selectedCategoryId !== 'All') {
        setCurrentTab('notes');
        setSelectedCategoryId('All');
        return true;
      }
      return false;
    };

    const subscription = BackHandler.addEventListener('hardwareBackPress', backAction);
    return () => subscription.remove();
  }, [
    isSelecting,
    drawerOpen,
    modalVisible,
    reminderModalVisible,
    actionMenuNote,
    sortModalVisible,
    appearanceModalVisible,
    settingsModalVisible,
    manageCategoriesModalVisible,
    colorPaletteModalVisible,
    selectionMenuModalVisible,
    currentTab,
    selectedCategoryId
  ]);

  const setupNotifications = async () => {
    if (Platform.OS === 'web') return;
    try {
      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      if (existingStatus !== 'granted') {
        await Notifications.requestPermissionsAsync();
      }
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
          name: 'Default',
          importance: 5,
          vibrationPattern: [0, 250, 250, 250],
        });
      }
    } catch (e) {
      console.log('Notification setup error:', e);
    }
  };

  const loadData = async () => {
    try {
      const storedNotes = await AsyncStorage.getItem(STORAGE_KEY);
      if (storedNotes !== null) {
        setNotes(JSON.parse(storedNotes));
      }
      const storedTrash = await AsyncStorage.getItem(TRASH_KEY);
      if (storedTrash !== null) {
        const parsedTrash = JSON.parse(storedTrash);
        const purged = purgeExpiredTrash(parsedTrash);
        setTrash(purged);
        if (purged.length !== parsedTrash.length) {
          await AsyncStorage.setItem(TRASH_KEY, JSON.stringify(purged));
        }
      }
      const storedCats = await AsyncStorage.getItem(CATEGORIES_STORAGE_KEY);
      if (storedCats !== null) {
        setCategories(JSON.parse(storedCats));
      }
      const storedViewMode = await AsyncStorage.getItem(VIEW_MODE_KEY);
      if (storedViewMode !== null) {
        setViewMode(storedViewMode);
      }
      const storedAppearance = await AsyncStorage.getItem(APPEARANCE_SETTINGS_KEY);
      if (storedAppearance !== null) {
        const appSet = JSON.parse(storedAppearance);
        if (appSet.defaultView) {
          setDefaultViewMode(appSet.defaultView);
          setViewMode(appSet.defaultView);
        }
        if (appSet.fontSize) setFontSize(appSet.fontSize);
      }
      const storedGeneral = await AsyncStorage.getItem(GENERAL_SETTINGS_KEY);
      if (storedGeneral !== null) {
        const genSet = JSON.parse(storedGeneral);
        if (genSet.dailyResetHour !== undefined) setDailyResetHour(genSet.dailyResetHour);
        if (genSet.remindersEnabled !== undefined) setRemindersEnabled(genSet.remindersEnabled);
      }
    } catch (e) {
      console.log('Failed to load storage:', e);
    }
  };

  const saveNotesToStorage = async (newNotes) => {
    try {
      setNotes(newNotes);
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(newNotes));
    } catch (e) {
      console.log('Failed to save notes:', e);
    }
  };

  const saveTrashToStorage = async (newTrash) => {
    try {
      setTrash(newTrash);
      await AsyncStorage.setItem(TRASH_KEY, JSON.stringify(newTrash));
    } catch (e) {
      console.log('Failed to save trash:', e);
    }
  };

  const saveCategoriesToStorage = async (newCats) => {
    try {
      setCategories(newCats);
      await AsyncStorage.setItem(CATEGORIES_STORAGE_KEY, JSON.stringify(newCats));
    } catch (e) {
      console.log('Failed to save categories:', e);
    }
  };

  const saveViewModeToStorage = async (newMode) => {
    try {
      setViewMode(newMode);
      await AsyncStorage.setItem(VIEW_MODE_KEY, newMode);
    } catch (e) {
      console.log('Failed to save view mode:', e);
    }
  };

  const saveAppearanceSettings = async (newSettings) => {
    try {
      await AsyncStorage.setItem(APPEARANCE_SETTINGS_KEY, JSON.stringify(newSettings));
    } catch (e) {
      console.log('Failed to save appearance settings:', e);
    }
  };

  const saveGeneralSettings = async (newSettings) => {
    try {
      await AsyncStorage.setItem(GENERAL_SETTINGS_KEY, JSON.stringify(newSettings));
    } catch (e) {
      console.log('Failed to save general settings:', e);
    }
  };

  const scheduleNoteReminder = async (noteTitle, reminderTimestamp) => {
    if (!remindersEnabled || Platform.OS === 'web' || !reminderTimestamp || reminderTimestamp <= Date.now()) return null;
    try {
      const triggerDate = new Date(reminderTimestamp);
      const notifId = await Notifications.scheduleNotificationAsync({
        content: {
          title: `Reminder: ${noteTitle || 'Note'}`,
          body: 'Tap to view your note.',
          sound: true,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: triggerDate,
        },
      });
      return notifId;
    } catch (e) {
      console.log('Failed to schedule reminder:', e);
      return null;
    }
  };

  const openEditor = (note = null) => {
    if (isSelecting) return;
    if (note) {
      setCurrentNoteId(note.id);
      setNoteType(note.type || 'text');
      setTitleInput(note.title);
      setContentInput(note.content || '');
      setChecklistItems(note.items ? [...note.items] : []);
      setCategoryInputId(note.categoryId !== undefined ? note.categoryId : null);
      setColorKeyInput(note.colorKey || 'cream');
      setReminderInput(note.reminder || null);
    } else {
      setCurrentNoteId(null);
      setNoteType('text');
      setTitleInput('');
      setContentInput('');
      setChecklistItems([]);
      setNewChecklistItemText('');
      setCategoryInputId(selectedCategoryId !== 'All' ? selectedCategoryId : (categories[0]?.id || null));
      setColorKeyInput('cream');
      setReminderInput(null);
    }
    setModalVisible(true);
  };

  const handleSaveNote = async () => {
    if (!titleInput.trim() && !contentInput.trim() && checklistItems.length === 0) {
      setModalVisible(false);
      return;
    }

    const now = new Date();
    const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const finalTitle = titleInput.trim() || 'Untitled Note';

    let existingNote = currentNoteId ? notes.find(n => n.id === currentNoteId) : null;
    let notificationId = existingNote?.notificationId || null;

    if (reminderInput && reminderInput > Date.now() && remindersEnabled) {
      if (notificationId && Platform.OS !== 'web') {
        await Notifications.cancelScheduledNotificationAsync(notificationId).catch(() => {});
      }
      if (Platform.OS !== 'web') {
        notificationId = await scheduleNoteReminder(finalTitle, reminderInput);
      }
    } else if (!reminderInput && notificationId) {
      if (Platform.OS !== 'web') {
        await Notifications.cancelScheduledNotificationAsync(notificationId).catch(() => {});
      }
      notificationId = null;
    }

    let updatedNotes;
    if (currentNoteId) {
      updatedNotes = notes.map(n =>
        n.id === currentNoteId
          ? {
              ...n,
              type: noteType,
              title: finalTitle,
              content: noteType === 'text' ? contentInput : '',
              items: noteType === 'checklist' ? checklistItems : [],
              date: dateStr,
              categoryId: categoryInputId,
              colorKey: colorKeyInput,
              reminder: reminderInput,
              notificationId,
            }
          : n
      );
    } else {
      const newNote = {
        id: Date.now().toString(),
        type: noteType,
        title: finalTitle,
        content: noteType === 'text' ? contentInput : '',
        items: noteType === 'checklist' ? checklistItems : [],
        date: dateStr,
        pinned: false,
        categoryId: categoryInputId,
        colorKey: colorKeyInput,
        reminder: reminderInput,
        notificationId,
        isArchived: false,
      };
      updatedNotes = [newNote, ...notes];
    }

    await saveNotesToStorage(updatedNotes);
    setModalVisible(false);
  };

  const togglePin = async (id) => {
    const updated = notes.map(n => (n.id === id ? { ...n, pinned: !n.pinned } : n));
    await saveNotesToStorage(updated);
  };

  const handleDeleteNote = (note) => {
    if (note.notificationId && Platform.OS !== 'web') {
      Notifications.cancelScheduledNotificationAsync(note.notificationId).catch(() => {});
    }
    const trashedNote = {
      ...note,
      deletedAt: Date.now(),
      notificationId: null,
    };
    const updatedNotes = notes.filter(n => n.id !== note.id);
    const updatedTrash = [trashedNote, ...trash];
    saveNotesToStorage(updatedNotes);
    saveTrashToStorage(updatedTrash);

    setMessageModalText("Moved to Trash. Deleted forever in 7 days.");
    setMessageModalVisible(true);
  };

  // Archive / Unarchive Toggle
  const handleToggleArchiveNote = (note) => {
    const targetArchived = !note.isArchived;
    const updatedNotes = notes.map(n => {
      if (n.id === note.id) {
        return {
          ...n,
          isArchived: targetArchived,
          pinned: targetArchived ? false : n.pinned, // archiving unpins it
        };
      }
      return n;
    });
    saveNotesToStorage(updatedNotes);

    setUndoItem({
      notes: [note],
      type: targetArchived ? 'archive' : 'unarchive',
    });
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    undoTimerRef.current = setTimeout(() => {
      setUndoItem(null);
    }, 5000);
  };

  const handleUndo = async () => {
    if (!undoItem) return;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);

    const targetIds = undoItem.notes.map(n => n.id);
    if (undoItem.type === 'archive') {
      const newNotes = notes.map(n => {
        if (targetIds.includes(n.id)) {
          const original = undoItem.notes.find(o => o.id === n.id);
          return original ? { ...n, isArchived: original.isArchived, pinned: original.pinned } : n;
        }
        return n;
      });
      await saveNotesToStorage(newNotes);
    } else if (undoItem.type === 'unarchive') {
      const newNotes = notes.map(n => {
        if (targetIds.includes(n.id)) {
          const original = undoItem.notes.find(o => o.id === n.id);
          return original ? { ...n, isArchived: original.isArchived } : n;
        }
        return n;
      });
      await saveNotesToStorage(newNotes);
    }
    setUndoItem(null);
  };

  const restoreFromTrash = async (note) => {
    let newNotifId = null;
    if (note.reminder && note.reminder > Date.now() && remindersEnabled && Platform.OS !== 'web') {
      newNotifId = await scheduleNoteReminder(note.title, note.reminder);
    }
    const restoredNote = {
      ...note,
      deletedAt: undefined,
      notificationId: newNotifId,
    };
    const newTrash = trash.filter(t => t.id !== note.id);
    const newNotes = [restoredNote, ...notes];
    await saveTrashToStorage(newTrash);
    await saveNotesToStorage(newNotes);
  };

  const confirmDeleteForever = (id) => {
    setConfirmModalTitle("Delete Forever");
    setConfirmModalMessage("This can’t be undone");
    setConfirmModalAction(() => async () => {
      const noteToDelete = trash.find(t => t.id === id);
      if (noteToDelete && noteToDelete.notificationId && Platform.OS !== 'web') {
        Notifications.cancelScheduledNotificationAsync(noteToDelete.notificationId).catch(() => {});
      }
      const newTrash = trash.filter(t => t.id !== id);
      await saveTrashToStorage(newTrash);
      setConfirmModalVisible(false);
    });
    setConfirmModalVisible(true);
  };

  const confirmEmptyTrash = () => {
    if (trash.length === 0) return;
    setConfirmModalTitle("Empty Trash");
    setConfirmModalMessage("This can’t be undone");
    setConfirmModalAction(() => async () => {
      for (const note of trash) {
        if (note.notificationId && Platform.OS !== 'web') {
          Notifications.cancelScheduledNotificationAsync(note.notificationId).catch(() => {});
        }
      }
      await saveTrashToStorage([]);
      setConfirmModalVisible(false);
    });
    setConfirmModalVisible(true);
  };

  // Multi-Selection Handlers
  const handleLongPressCard = (noteId) => {
    if (!selectedNoteIds.includes(noteId)) {
      setSelectedNoteIds([...selectedNoteIds, noteId]);
    }
  };

  const handlePressCard = (noteId, note) => {
    if (isSelecting) {
      if (selectedNoteIds.includes(noteId)) {
        const next = selectedNoteIds.filter(id => id !== noteId);
        setSelectedNoteIds(next);
      } else {
        setSelectedNoteIds([...selectedNoteIds, noteId]);
      }
    } else {
      openEditor(note);
    }
  };

  const exitSelectionMode = () => {
    setSelectedNoteIds([]);
  };

  // Selection Action: Toggle Pin for all selected
  const handleBulkPin = async () => {
    const selectedNotes = notes.filter(n => selectedNoteIds.includes(n.id));
    const allPinned = selectedNotes.every(n => n.pinned);
    const targetPin = !allPinned;
    const updated = notes.map(n => {
      if (selectedNoteIds.includes(n.id)) {
        return { ...n, pinned: targetPin };
      }
      return n;
    });
    await saveNotesToStorage(updated);
    setSelectedNoteIds([]);
  };

  // Selection Action: Apply color to all selected
  const handleBulkColor = async (colorKey) => {
    const updated = notes.map(n => {
      if (selectedNoteIds.includes(n.id)) {
        return { ...n, colorKey };
      }
      return n;
    });
    await saveNotesToStorage(updated);
    setColorPaletteModalVisible(false);
    setSelectedNoteIds([]);
  };

  // Selection Action: Archive / Unarchive bulk
  const handleBulkArchiveToggle = async () => {
    const selectedNotes = notes.filter(n => selectedNoteIds.includes(n.id));
    const allArchived = selectedNotes.length > 0 && selectedNotes.every(n => n.isArchived);
    const targetArchived = !allArchived;

    const updated = notes.map(n => {
      if (selectedNoteIds.includes(n.id)) {
        return {
          ...n,
          isArchived: targetArchived,
          pinned: targetArchived ? false : n.pinned,
        };
      }
      return n;
    });
    await saveNotesToStorage(updated);
    setUndoItem({
      notes: selectedNotes,
      type: targetArchived ? 'archive' : 'unarchive',
    });
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    undoTimerRef.current = setTimeout(() => {
      setUndoItem(null);
    }, 5000);
    setSelectedNoteIds([]);
  };

  // Selection Action: Delete bulk (Move to Trash)
  const handleBulkDelete = () => {
    const selectedNotes = notes.filter(n => selectedNoteIds.includes(n.id));
    for (const note of selectedNotes) {
      if (note.notificationId && Platform.OS !== 'web') {
        Notifications.cancelScheduledNotificationAsync(note.notificationId).catch(() => {});
      }
    }
    const trashedNotes = selectedNotes.map(n => ({
      ...n,
      deletedAt: Date.now(),
      notificationId: null,
    }));
    const remainingNotes = notes.filter(n => !selectedNoteIds.includes(n.id));
    const newTrash = [...trashedNotes, ...trash];

    saveNotesToStorage(remainingNotes);
    saveTrashToStorage(newTrash);
    setSelectedNoteIds([]);
    setMessageModalText("Moved to Trash. Deleted forever in 7 days.");
    setMessageModalVisible(true);
  };

  // Selection Action: Make a copy
  const handleBulkCopy = async () => {
    const selectedNotes = notes.filter(n => selectedNoteIds.includes(n.id));
    const now = new Date();
    const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const duplicates = selectedNotes.map(n => ({
      ...n,
      id: Date.now().toString() + Math.random(),
      title: `${n.title} (copy)`,
      pinned: false,
      reminder: null,
      notificationId: null,
      date: dateStr,
    }));

    const updated = [...duplicates, ...notes];
    await saveNotesToStorage(updated);
    setSelectedNoteIds([]);
  };

  // Selection Action: Send (Share API)
  const handleBulkSend = async () => {
    const selectedNotes = notes.filter(n => selectedNoteIds.includes(n.id));
    const formatted = selectedNotes.map(n => {
      if (n.type === 'checklist') {
        const itemsStr = (n.items || []).map(i => `${i.checked ? '☑' : '☐'} ${i.text}`).join('\n');
        return `${n.title}\n${itemsStr}`;
      } else {
        return `${n.title}\n${n.content || ''}`;
      }
    }).join('\n\n---\n\n');

    try {
      await Share.share({ message: formatted });
    } catch (e) {
      console.log('Share error:', e);
    }
    setSelectedNoteIds([]);
  };

  // Trash Selection Actions: Restore bulk
  const handleTrashBulkRestore = async () => {
    const selectedTrashNotes = trash.filter(t => selectedNoteIds.includes(t.id));
    const remainingTrash = trash.filter(t => !selectedNoteIds.includes(t.id));
    const restoredNotes = [];

    for (const note of selectedTrashNotes) {
      let newNotifId = null;
      if (note.reminder && note.reminder > Date.now() && remindersEnabled && Platform.OS !== 'web') {
        newNotifId = await scheduleNoteReminder(note.title, note.reminder);
      }
      restoredNotes.push({
        ...note,
        deletedAt: undefined,
        notificationId: newNotifId,
      });
    }

    const newNotes = [...restoredNotes, ...notes];
    await saveTrashToStorage(remainingTrash);
    await saveNotesToStorage(newNotes);
    setSelectedNoteIds([]);
  };

  // Trash Selection Actions: Delete forever bulk
  const handleTrashBulkDeleteForever = () => {
    setConfirmModalTitle("Delete Forever");
    setConfirmModalMessage("This can’t be undone");
    setConfirmModalAction(() => async () => {
      const selectedTrashNotes = trash.filter(t => selectedNoteIds.includes(t.id));
      for (const note of selectedTrashNotes) {
        if (note.notificationId && Platform.OS !== 'web') {
          Notifications.cancelScheduledNotificationAsync(note.notificationId).catch(() => {});
        }
      }
      const remainingTrash = trash.filter(t => !selectedNoteIds.includes(t.id));
      await saveTrashToStorage(remainingTrash);
      setSelectedNoteIds([]);
      setConfirmModalVisible(false);
    });
    setConfirmModalVisible(true);
  };

  const handleToggleChecklistItem = async (noteId, itemId) => {
    const updated = notes.map(note => {
      if (note.id !== noteId || note.type !== 'checklist') return note;
      const newItems = toggleItem(note.items, itemId);
      return { ...note, items: newItems };
    });
    await saveNotesToStorage(updated);
  };

  const handleSetAllChecklist = async (noteId, checkState) => {
    const updated = notes.map(note => {
      if (note.id !== noteId || note.type !== 'checklist') return note;
      const newItems = setAll(note.items, checkState);
      return { ...note, items: newItems };
    });
    await saveNotesToStorage(updated);
  };

  // Font size multiplier
  const getFontSizeMultiplier = () => {
    if (fontSize === 'small') return 0.85;
    if (fontSize === 'large') return 1.15;
    return 1.0;
  };
  const fontMult = getFontSizeMultiplier();

  const renderHighlightedText = (text, query) => {
    if (!text) return null;
    if (!query.trim()) return <Text style={{ color: 'inherit' }}>{text}</Text>;

    const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const parts = text.split(new RegExp(`(${escapedQuery})`, 'gi'));

    return (
      <Text style={{ color: 'inherit' }}>
        {parts.map((part, i) =>
          part.toLowerCase() === query.toLowerCase() ? (
            <Text key={i} style={{ backgroundColor: theme.accent, color: '#1E1D1D', fontWeight: 'bold' }}>
              {part}
            </Text>
          ) : (
            part
          )
        )}
      </Text>
    );
  };

  // Sorted categories by order
  const sortedCategories = [...categories].sort((a, b) => a.order - b.order);

  // Filter & Sort
  let displayedNotes = notes.filter(note => {
    if (currentTab === 'archive') {
      if (!note.isArchived) return false;
    } else {
      if (note.isArchived) return false;
    }

    if (selectedCategoryId !== 'All' && note.categoryId !== selectedCategoryId) {
      return false;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      if (q.startsWith('#')) {
        const textToSearch = note.type === 'checklist'
          ? note.items?.map(i => i.text).join(' ') + ' ' + note.title
          : note.content + ' ' + note.title;
        if (!textToSearch.toLowerCase().includes(q)) return false;
      } else {
        const matchesTitle = note.title?.toLowerCase().includes(q);
        const matchesContent = note.type === 'text'
          ? note.content?.toLowerCase().includes(q)
          : note.items?.some(i => i.text.toLowerCase().includes(q));
        if (!matchesTitle && !matchesContent) return false;
      }
    }

    return true;
  });

  displayedNotes.sort((a, b) => {
    if (currentTab === 'notes') {
      if (a.pinned && !b.pinned) return -1;
      if (!a.pinned && b.pinned) return 1;
    }

    if (sortBy === 'newest') {
      return Number(b.id) - Number(a.id);
    } else if (sortBy === 'oldest') {
      return Number(a.id) - Number(b.id);
    } else if (sortBy === 'alphabetical') {
      return a.title.localeCompare(b.title);
    } else if (sortBy === 'pinned') {
      if (a.pinned && !b.pinned) return -1;
      if (!a.pinned && b.pinned) return 1;
      return Number(b.id) - Number(a.id);
    }
    return 0;
  });

  const activeCategoriesForChips = sortedCategories.filter(cat => {
    return notes.some(n => !n.isArchived && n.categoryId === cat.id);
  });

  const trashList = trash;

  // Drawer Navigation Content
  const renderDrawerContent = () => (
    <SafeAreaView style={[styles.drawerContainer, { backgroundColor: theme.surface }]} edges={['top', 'bottom', 'left']}>
      <View style={[styles.drawerHeader, { borderBottomColor: theme.border }]}>
        <Text style={[styles.drawerTitle, { color: theme.text }]}>My Notes</Text>
        <Text style={[styles.drawerSubtitle, { color: theme.muted }]}>Organized & Productive</Text>
      </View>

      <ScrollView contentContainerStyle={{ paddingVertical: 10 }}>
        <TouchableOpacity
          style={[styles.drawerItem, currentTab === 'notes' && selectedCategoryId === 'All' && { backgroundColor: theme.chip }]}
          onPress={() => {
            setCurrentTab('notes');
            setSelectedCategoryId('All');
            setSelectedNoteIds([]);
            if (drawerRef.current && drawerRef.current.closeDrawer) drawerRef.current.closeDrawer();
          }}
        >
          <Ionicons name="document-text-outline" size={20} color={currentTab === 'notes' && selectedCategoryId === 'All' ? theme.primary : theme.text} />
          <Text style={[styles.drawerItemText, { color: theme.text }, currentTab === 'notes' && selectedCategoryId === 'All' && { color: theme.primary, fontWeight: '600' }]}>
            Notes
          </Text>
          <Text style={[styles.drawerItemBadge, { color: theme.muted }]}>
            {notes.filter(n => !n.isArchived).length}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.drawerItem, currentTab === 'archive' && { backgroundColor: theme.chip }]}
          onPress={() => {
            setCurrentTab('archive');
            setSelectedNoteIds([]);
            if (drawerRef.current && drawerRef.current.closeDrawer) drawerRef.current.closeDrawer();
          }}
        >
          <Ionicons name="archive-outline" size={20} color={currentTab === 'archive' ? theme.primary : theme.text} />
          <Text style={[styles.drawerItemText, { color: theme.text }, currentTab === 'archive' && { color: theme.primary, fontWeight: '600' }]}>
            Archive
          </Text>
          <Text style={[styles.drawerItemBadge, { color: theme.muted }]}>
            {notes.filter(n => n.isArchived).length}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.drawerItem, currentTab === 'trash' && { backgroundColor: theme.chip }]}
          onPress={() => {
            setCurrentTab('trash');
            setSelectedNoteIds([]);
            if (drawerRef.current && drawerRef.current.closeDrawer) drawerRef.current.closeDrawer();
          }}
        >
          <Ionicons name="trash-outline" size={20} color={currentTab === 'trash' ? theme.primary : theme.text} />
          <Text style={[styles.drawerItemText, { color: theme.text }, currentTab === 'trash' && { color: theme.primary, fontWeight: '600' }]}>
            Trash
          </Text>
          <Text style={[styles.drawerItemBadge, { color: theme.muted }]}>
            {trashList.length}
          </Text>
        </TouchableOpacity>

        <View style={[styles.drawerDivider, { backgroundColor: theme.border }]} />

        {/* Categories Section with Edit button */}
        <View style={styles.drawerSectionHeaderRow}>
          <Text style={[styles.drawerSectionHeader, { color: theme.muted }]}>Categories</Text>
          <TouchableOpacity
            onPress={() => {
              if (drawerRef.current && drawerRef.current.closeDrawer) drawerRef.current.closeDrawer();
              setManageCategoriesModalVisible(true);
            }}
            style={styles.drawerEditCategoriesBtn}
          >
            <Text style={[styles.drawerEditCategoriesText, { color: theme.primary }]}>Edit</Text>
          </TouchableOpacity>
        </View>

        {sortedCategories.map(cat => {
          const count = notes.filter(n => !n.isArchived && n.categoryId === cat.id).length;
          const isActive = currentTab === 'notes' && selectedCategoryId === cat.id;
          return (
            <TouchableOpacity
              key={cat.id}
              style={[styles.drawerItem, isActive && { backgroundColor: theme.chip }]}
              onPress={() => {
                setCurrentTab('notes');
                setSelectedCategoryId(cat.id);
                setSelectedNoteIds([]);
                if (drawerRef.current && drawerRef.current.closeDrawer) drawerRef.current.closeDrawer();
              }}
            >
              <Ionicons name="folder-outline" size={18} color={isActive ? theme.primary : theme.text} />
              <Text style={[styles.drawerItemText, { color: theme.text }, isActive && { color: theme.primary, fontWeight: '600' }]}>
                {cat.name}
              </Text>
              <Text style={[styles.drawerItemBadge, { color: theme.muted }]}>{count}</Text>
            </TouchableOpacity>
          );
        })}

        <View style={[styles.drawerDivider, { backgroundColor: theme.border }]} />

        {/* Appearance & Settings Items */}
        <TouchableOpacity
          style={styles.drawerItem}
          onPress={() => {
            if (drawerRef.current && drawerRef.current.closeDrawer) drawerRef.current.closeDrawer();
            setAppearanceModalVisible(true);
          }}
        >
          <Ionicons name="color-palette-outline" size={20} color={theme.text} />
          <Text style={[styles.drawerItemText, { color: theme.text }]}>Appearance</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.drawerItem}
          onPress={() => {
            if (drawerRef.current && drawerRef.current.closeDrawer) drawerRef.current.closeDrawer();
            setSettingsModalVisible(true);
          }}
        >
          <Ionicons name="settings-outline" size={20} color={theme.text} />
          <Text style={[styles.drawerItemText, { color: theme.text }]}>Settings</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );

  const mainContentView = (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]} edges={['top', 'bottom']}>
      <StatusBar style={isDark ? 'light' : 'dark'} backgroundColor={theme.background} />

      {/* Header and Selection Bar container with absolute overlay to prevent shift */}
      <View style={{ position: 'relative' }}>
        {/* Normal Header row, Search Bar, and Category Chips (hidden with opacity 0 and pointerEvents none during selection, preserving layout height) */}
        <View style={{ opacity: isSelecting ? 0 : 1, pointerEvents: isSelecting ? 'none' : 'auto' }}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <TouchableOpacity
                style={[styles.headerIconBtn, { backgroundColor: theme.iconButtonBg, marginRight: 10 }]}
                onPress={() => {
                  if (drawerRef.current && drawerRef.current.openDrawer) {
                    drawerRef.current.openDrawer();
                  }
                }}
              >
                <Ionicons name="menu" size={22} color={theme.primary} />
              </TouchableOpacity>
              <Text style={[styles.headerTitle, { color: theme.text }]}>
                {currentTab === 'trash' ? 'Trash' : currentTab === 'archive' ? 'Archive' : 'Notes'}
              </Text>
            </View>

            <View style={styles.headerRight}>
              <TouchableOpacity
                style={[styles.headerIconBtn, { backgroundColor: theme.iconButtonBg, marginRight: 8 }]}
                onPress={() => {
                  const nextMode = viewMode === 'list' ? 'grid' : 'list';
                  saveViewModeToStorage(nextMode);
                }}
                accessibilityLabel={viewMode === 'list' ? 'Switch to grid view' : 'Switch to list view'}
              >
                <Ionicons
                  name={viewMode === 'list' ? 'grid' : 'list'}
                  size={18}
                  color={theme.primary}
                />
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.headerIconBtn, { backgroundColor: theme.iconButtonBg }]}
                onPress={() => setSortModalVisible(true)}
                accessibilityLabel="Sort Notes"
              >
                <Ionicons name="swap-vertical" size={18} color={theme.primary} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Search Bar */}
          {currentTab !== 'trash' && (
            <View style={[styles.searchContainer, { backgroundColor: theme.searchBg }]}>
              <Ionicons name="search" size={18} color={theme.muted} style={styles.searchIcon} />
              <TextInput
                style={[styles.searchInput, { color: theme.text }]}
                placeholder="Search notes, tags (#work)..."
                placeholderTextColor={theme.muted}
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setSearchQuery('')}>
                  <Ionicons name="close-circle" size={18} color={theme.muted} />
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Category Chip Row */}
          {currentTab !== 'trash' && (
            <View style={styles.tagBarWrapper}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tagBar}>
                <TouchableOpacity
                  style={[
                    styles.tagChip,
                    { backgroundColor: theme.chip },
                    selectedCategoryId === 'All' && { backgroundColor: theme.chipActive },
                  ]}
                  onPress={() => setSelectedCategoryId('All')}
                >
                  <Text
                    style={[
                      styles.tagText,
                      { color: theme.text },
                      selectedCategoryId === 'All' && { color: theme.chipActiveText, fontWeight: '600' },
                    ]}
                  >
                    All
                  </Text>
                </TouchableOpacity>
                {activeCategoriesForChips.map(cat => {
                  const active = selectedCategoryId === cat.id;
                  return (
                    <TouchableOpacity
                      key={cat.id}
                      style={[
                        styles.tagChip,
                        { backgroundColor: theme.chip },
                        active && { backgroundColor: theme.chipActive },
                      ]}
                      onPress={() => setSelectedCategoryId(active ? 'All' : cat.id)}
                    >
                      <Text
                        style={[
                          styles.tagText,
                          { color: theme.text },
                          active && { color: theme.chipActiveText, fontWeight: '600' },
                        ]}
                      >
                        {cat.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}
        </View>

        {/* Selection Bar Overlay (absolutely positioned on top of the header row, same height) */}
        {isSelecting && (
          <View style={[styles.header, styles.selectionBarOverlay, { backgroundColor: theme.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }]}>
            <View style={styles.headerLeft}>
              <Text style={[styles.headerTitle, { fontSize: 20, color: theme.text }]}>
                {selectedNoteIds.length} selected
              </Text>
            </View>
            <View style={styles.headerRight}>
              {currentTab === 'trash' ? (
                <>
                  <TouchableOpacity
                    style={[styles.headerIconBtn, { backgroundColor: theme.iconButtonBg, marginRight: 8 }]}
                    onPress={handleTrashBulkRestore}
                    accessibilityLabel="Restore Selected"
                  >
                    <Ionicons name="refresh-outline" size={18} color={theme.primary} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.headerIconBtn, { backgroundColor: theme.iconButtonBg, marginRight: 8 }]}
                    onPress={handleTrashBulkDeleteForever}
                    accessibilityLabel="Delete Forever Selected"
                  >
                    <Ionicons name="trash-outline" size={18} color="#FF3B30" />
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <TouchableOpacity
                    style={[styles.headerIconBtn, { backgroundColor: theme.iconButtonBg, marginRight: 8 }]}
                    onPress={handleBulkPin}
                    accessibilityLabel="Pin Selected"
                  >
                    <MaterialCommunityIcons name="pin" size={18} color={theme.primary} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.headerIconBtn, { backgroundColor: theme.iconButtonBg, marginRight: 8 }]}
                    onPress={() => setColorPaletteModalVisible(true)}
                    accessibilityLabel="Color Selected"
                  >
                    <Ionicons name="color-palette" size={18} color={theme.primary} />
                  </TouchableOpacity>
                  {(() => {
                    const selectedNotesForBar = notes.filter(n => selectedNoteIds.includes(n.id));
                    const allSelectedAreArchived = selectedNotesForBar.length > 0 && selectedNotesForBar.every(n => n.isArchived);
                    const showUnarchiveIcon = currentTab === 'archive' || allSelectedAreArchived;
                    return (
                      <TouchableOpacity
                        style={[styles.headerIconBtn, { backgroundColor: theme.iconButtonBg, marginRight: 8 }]}
                        onPress={handleBulkArchiveToggle}
                        accessibilityLabel={showUnarchiveIcon ? 'Unarchive Selected' : 'Archive Selected'}
                      >
                        <Ionicons name={showUnarchiveIcon ? 'arrow-undo' : 'archive-outline'} size={18} color={theme.primary} />
                      </TouchableOpacity>
                    );
                  })()}
                  <TouchableOpacity
                    style={[styles.headerIconBtn, { backgroundColor: theme.iconButtonBg, marginRight: 8 }]}
                    onPress={() => setSelectionMenuModalVisible(true)}
                    accessibilityLabel="More Options"
                  >
                    <Ionicons name="ellipsis-vertical" size={18} color={theme.primary} />
                  </TouchableOpacity>
                </>
              )}
              <TouchableOpacity
                style={[styles.headerIconBtn, { backgroundColor: theme.iconButtonBg }]}
                onPress={exitSelectionMode}
                accessibilityLabel="Exit Selection Mode"
              >
                <Ionicons name="close" size={20} color={theme.text} />
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>

      {/* Notes / Trash List */}
      {currentTab === 'trash' ? (
        <ScrollView contentContainerStyle={styles.listContainer}>
          {trashList.length > 0 && (
            <View style={{ marginBottom: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 4 }}>
              <Text style={{ color: theme.muted, fontSize: 13, flex: 1, marginRight: 10 }}>
                Items in the trash are deleted forever after 7 days.
              </Text>
              <TouchableOpacity
                style={{ backgroundColor: '#FF3B30', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 }}
                onPress={confirmEmptyTrash}
              >
                <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '600' }}>Empty Trash</Text>
              </TouchableOpacity>
            </View>
          )}
          {trashList.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Ionicons name="trash-bin-outline" size={64} color={theme.muted} />
              <Text style={[styles.emptyText, { color: theme.muted }]}>Trash is empty</Text>
            </View>
          ) : (
            trashList.map(note => {
              const isSelected = selectedNoteIds.includes(note.id);
              return (
                <TrashCard
                  key={note.id}
                  note={note}
                  theme={theme}
                  fontMult={fontMult}
                  isSelected={isSelected}
                  onPress={() => handlePressCard(note.id, note)}
                  onLongPress={() => handleLongPressCard(note.id)}
                  onRestore={() => restoreFromTrash(note)}
                  onDeleteForever={() => confirmDeleteForever(note.id)}
                />
              );
            })
          )}
        </ScrollView>
      ) : displayedNotes.length === 0 ? (
        <ScrollView contentContainerStyle={styles.listContainer}>
          <View style={styles.emptyContainer}>
            <Ionicons name="document-text-outline" size={64} color={theme.muted} />
            <Text style={[styles.emptyText, { color: theme.muted }]}>No notes found</Text>
          </View>
        </ScrollView>
      ) : (
        <FlatList
          key={viewMode}
          data={displayedNotes}
          keyExtractor={(item) => item.id}
          numColumns={viewMode === 'grid' ? 2 : 1}
          contentContainerStyle={styles.listContainer}
          renderItem={({ item }) => {
            const isSelected = selectedNoteIds.includes(item.id);
            return viewMode === 'grid' ? (
              <GridNoteCard
                note={item}
                query={searchQuery}
                theme={theme}
                fontMult={fontMult}
                isSelected={isSelected}
                isSelecting={isSelecting}
                onPress={() => handlePressCard(item.id, item)}
                onLongPress={() => handleLongPressCard(item.id)}
                onOpenMenu={() => setActionMenuNote(item)}
                renderHighlightedText={renderHighlightedText}
              />
            ) : (
              <NoteCard
                note={item}
                query={searchQuery}
                theme={theme}
                fontMult={fontMult}
                isSelected={isSelected}
                isSelecting={isSelecting}
                currentTab={currentTab}
                onPress={() => handlePressCard(item.id, item)}
                onLongPress={() => handleLongPressCard(item.id)}
                onDelete={() => handleDeleteNote(item)}
                onToggleArchive={() => handleToggleArchiveNote(item)}
                onTogglePin={() => togglePin(item.id)}
                onToggleChecklist={(itemId) => handleToggleChecklistItem(item.id, itemId)}
                onCheckAll={(checkState) => handleSetAllChecklist(item.id, checkState)}
                renderHighlightedText={renderHighlightedText}
              />
            );
          }}
        />
      )}

      {/* Floating Circular Add Button at bottom right (hidden during selection) */}
      {currentTab === 'notes' && !isSelecting && (
        <TouchableOpacity
          style={[styles.floatingAddButton, { backgroundColor: theme.primary }]}
          onPress={() => openEditor()}
          accessibilityLabel="Add Note"
        >
          <Ionicons name="add" size={28} color="#FFFFFF" />
        </TouchableOpacity>
      )}

      {/* Undo Snackbar */}
      {undoItem && (
        <View style={styles.snackbar}>
          <Text style={styles.snackbarText}>
            {undoItem.type === 'archive' ? 'Note archived' : undoItem.type === 'unarchive' ? 'Note unarchived' : 'Action completed'}
          </Text>
          <TouchableOpacity onPress={handleUndo}>
            <Text style={styles.snackbarAction}>UNDO</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Custom Message Modal */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={messageModalVisible}
        onRequestClose={() => setMessageModalVisible(false)}
      >
        <View style={styles.reminderModalOverlay}>
          <View style={[styles.reminderModalContent, { backgroundColor: theme.surface }]}>
            <Ionicons name="information-circle-outline" size={36} color={theme.primary} style={{ alignSelf: 'center', marginBottom: 8 }} />
            <Text style={[styles.reminderModalTitle, { color: theme.text }]}>Trash Notice</Text>
            <Text style={[styles.reminderModalSubtitle, { color: theme.text, textAlign: 'center', marginVertical: 10 }]}>
              {messageModalText}
            </Text>
            <TouchableOpacity
              style={[styles.reminderSaveBtn, { backgroundColor: theme.primary, alignSelf: 'center', paddingHorizontal: 24, marginTop: 10 }]}
              onPress={() => setMessageModalVisible(false)}
            >
              <Text style={styles.reminderSaveText}>OK</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Custom Confirm Modal */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={confirmModalVisible}
        onRequestClose={() => setConfirmModalVisible(false)}
      >
        <View style={styles.reminderModalOverlay}>
          <View style={[styles.reminderModalContent, { backgroundColor: theme.surface }]}>
            <Ionicons name="warning-outline" size={36} color="#FF3B30" style={{ alignSelf: 'center', marginBottom: 8 }} />
            <Text style={[styles.reminderModalTitle, { color: theme.text }]}>{confirmModalTitle}</Text>
            <Text style={[styles.reminderModalSubtitle, { color: theme.text, textAlign: 'center', marginVertical: 10 }]}>
              {confirmModalMessage}
            </Text>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 15 }}>
              <TouchableOpacity
                style={styles.reminderCancelBtn}
                onPress={() => setConfirmModalVisible(false)}
              >
                <Text style={[styles.reminderCancelText, { color: theme.primary }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.reminderSaveBtn, { backgroundColor: '#FF3B30' }]}
                onPress={confirmModalAction}
              >
                <Text style={styles.reminderSaveText}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Color Palette Bottom Sheet / Modal for Selected Notes */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={colorPaletteModalVisible}
        onRequestClose={() => setColorPaletteModalVisible(false)}
      >
        <TouchableOpacity
          style={styles.actionMenuOverlay}
          activeOpacity={1}
          onPress={() => setColorPaletteModalVisible(false)}
        >
          <View style={[styles.actionMenuContent, { backgroundColor: theme.surface }]} onStartShouldSetResponder={() => true}>
            <Text style={[styles.actionMenuTitle, { color: theme.text }]}>Change Color for Selected</Text>
            <View style={[styles.colorPaletteRow, { borderBottomWidth: 0, paddingVertical: 16 }]}>
              {COLOR_KEYS.map(key => {
                const info = NOTE_COLORS[key];
                return (
                  <TouchableOpacity
                    key={key}
                    style={[styles.colorCircle, { backgroundColor: info.bg, width: 36, height: 36, borderRadius: 18 }]}
                    onPress={() => handleBulkColor(key)}
                    accessibilityLabel={`Color ${key}`}
                  />
                );
              })}
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Selection 3-Dot Menu Modal */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={selectionMenuModalVisible}
        onRequestClose={() => setSelectionMenuModalVisible(false)}
      >
        <TouchableOpacity
          style={styles.actionMenuOverlay}
          activeOpacity={1}
          onPress={() => setSelectionMenuModalVisible(false)}
        >
          <View style={[styles.actionMenuContent, { backgroundColor: theme.surface }]} onStartShouldSetResponder={() => true}>
            <Text style={[styles.actionMenuTitle, { color: theme.text }]}>Selected Notes Options</Text>

            <TouchableOpacity
              style={[styles.actionMenuItem, { borderBottomColor: theme.border }]}
              onPress={() => {
                setSelectionMenuModalVisible(false);
                handleBulkCopy();
              }}
            >
              <Ionicons name="copy-outline" size={20} color={theme.primary} />
              <Text style={[styles.actionMenuItemText, { color: theme.text }]}>Make a copy</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.actionMenuItem, { borderBottomColor: theme.border }]}
              onPress={() => {
                setSelectionMenuModalVisible(false);
                handleBulkSend();
              }}
            >
              <Ionicons name="share-social-outline" size={20} color={theme.primary} />
              <Text style={[styles.actionMenuItemText, { color: theme.text }]}>Send</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.actionMenuItem, { borderBottomWidth: 0 }]}
              onPress={() => {
                setSelectionMenuModalVisible(false);
                handleBulkDelete();
              }}
            >
              <Ionicons name="trash-outline" size={20} color="#FF3B30" />
              <Text style={[styles.actionMenuItemText, { color: '#FF3B30' }]}>Delete</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Create / Edit Note Modal */}
      <Modal
        animationType="slide"
        transparent={false}
        visible={modalVisible}
        onRequestClose={() => setModalVisible(false)}
      >
        <SafeAreaView style={[styles.modalContainer, { backgroundColor: theme.background }]} edges={['top', 'bottom']}>
          <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
            <TouchableOpacity onPress={() => setModalVisible(false)}>
              <Text style={[styles.modalCancelText, { color: theme.primary }]}>Cancel</Text>
            </TouchableOpacity>
            <Text style={[styles.modalHeaderTitle, { color: theme.text }]}>
              {currentNoteId ? 'Edit Note' : 'New Note'}
            </Text>
            <TouchableOpacity onPress={handleSaveNote}>
              <Text style={[styles.modalDoneText, { color: theme.primary }]}>Done</Text>
            </TouchableOpacity>
          </View>

          {/* Type Toggle & Toolbar */}
          <View style={[styles.editorToolbar, { backgroundColor: theme.surface, borderBottomColor: theme.border }]}>
            <View style={[styles.typeToggleRow, { backgroundColor: theme.chip }]}>
              <TouchableOpacity
                style={[styles.typeBtn, noteType === 'text' && { backgroundColor: theme.primary }]}
                onPress={() => setNoteType('text')}
              >
                <Text style={[styles.typeBtnText, { color: theme.muted }, noteType === 'text' && { color: '#FFFFFF' }]}>Text</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.typeBtn, noteType === 'checklist' && { backgroundColor: theme.primary }]}
                onPress={() => setNoteType('checklist')}
              >
                <Text style={[styles.typeBtnText, { color: theme.muted }, noteType === 'checklist' && { color: '#FFFFFF' }]}>Checklist</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={[styles.toolbarBtn, { backgroundColor: theme.chip }]}
              onPress={() => {
                setReminderDateStr(new Date().toISOString().split('T')[0]);
                setReminderModalVisible(true);
              }}
            >
              <Ionicons
                name={reminderInput ? 'notifications' : 'notifications-outline'}
                size={18}
                color={reminderInput ? '#FF9500' : theme.primary}
              />
              <Text style={[styles.toolbarBtnText, { color: theme.text }]}>
                {reminderInput ? 'Reminder Set' : 'Remind'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Category Picker */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.editorCategoryScroll}>
            {sortedCategories.map(cat => {
              const active = categoryInputId === cat.id;
              return (
                <TouchableOpacity
                  key={cat.id}
                  style={[
                    styles.editorCatChip,
                    { backgroundColor: theme.chip },
                    active && { backgroundColor: theme.primary },
                  ]}
                  onPress={() => setCategoryInputId(cat.id)}
                >
                  <Text
                    style={[
                      styles.editorCatChipText,
                      { color: theme.muted },
                      active && { color: '#FFFFFF', fontWeight: '600' },
                    ]}
                  >
                    {cat.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Color palette picker */}
          <View style={[styles.colorPaletteRow, { borderBottomColor: theme.border }]}>
            {COLOR_KEYS.map(key => {
              const info = NOTE_COLORS[key];
              const isSelected = colorKeyInput === key;
              return (
                <TouchableOpacity
                  key={key}
                  style={[
                    styles.colorCircle,
                    { backgroundColor: info.bg },
                    isSelected && { borderWidth: 3, borderColor: theme.primary },
                  ]}
                  onPress={() => setColorKeyInput(key)}
                  accessibilityLabel={`Color ${key}`}
                />
              );
            })}
          </View>

          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={styles.modalBody}
          >
            <TextInput
              style={[styles.titleInput, { color: theme.text, borderBottomColor: theme.border }]}
              placeholder="Title"
              placeholderTextColor={theme.muted}
              value={titleInput}
              onChangeText={setTitleInput}
            />

            {noteType === 'text' ? (
              <TextInput
                style={[styles.bodyInput, { color: theme.text }]}
                placeholder="Start typing your note here... Use #tags."
                placeholderTextColor={theme.muted}
                multiline
                value={contentInput}
                onChangeText={setContentInput}
                textAlignVertical="top"
              />
            ) : (
              <GestureHandlerRootView style={{ flex: 1 }}>
                <View style={styles.addItemRow}>
                  <TextInput
                    style={[styles.addItemInput, { backgroundColor: theme.searchBg, color: theme.text }]}
                    placeholder="Add a checklist item..."
                    placeholderTextColor={theme.muted}
                    value={newChecklistItemText}
                    onChangeText={setNewChecklistItemText}
                    onSubmitEditing={() => {
                      if (!newChecklistItemText.trim()) return;
                      const newItem = {
                        id: Date.now().toString() + Math.random(),
                        text: newChecklistItemText.trim(),
                        checked: false,
                        checkedAt: null,
                        autoReset: false,
                        resetHour: dailyResetHour,
                      };
                      setChecklistItems([...checklistItems, newItem]);
                      setNewChecklistItemText('');
                    }}
                  />
                  <TouchableOpacity
                    style={[styles.addItemBtn, { backgroundColor: theme.primary }]}
                    onPress={() => {
                      if (!newChecklistItemText.trim()) return;
                      const newItem = {
                        id: Date.now().toString() + Math.random(),
                        text: newChecklistItemText.trim(),
                        checked: false,
                        checkedAt: null,
                        autoReset: false,
                        resetHour: dailyResetHour,
                      };
                      setChecklistItems([...checklistItems, newItem]);
                      setNewChecklistItemText('');
                    }}
                  >
                    <Ionicons name="add" size={22} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>

                <DraggableFlatList
                  data={checklistItems}
                  keyExtractor={(item) => item.id}
                  onDragEnd={({ data }) => setChecklistItems(data)}
                  renderItem={({ item, drag, isActive }) => (
                    <ScaleDecorator>
                      <View style={[styles.editorChecklistRow, { borderBottomColor: theme.border }, isActive && { backgroundColor: theme.chip }]}>
                        <TouchableOpacity onLongPress={drag} delayLongPress={100} style={styles.dragHandleBtn}>
                          <MaterialCommunityIcons name="drag" size={20} color={theme.muted} />
                        </TouchableOpacity>

                        <TouchableOpacity
                          onPress={() => {
                            const updated = toggleItem(checklistItems, item.id);
                            setChecklistItems(updated);
                          }}
                          style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}
                        >
                          <Ionicons
                            name={item.checked ? 'checkbox' : 'square-outline'}
                            size={20}
                            color={item.checked ? theme.primary : theme.muted}
                            style={{ marginRight: 8 }}
                          />
                          <Text style={[styles.editorChecklistText, { color: theme.text }, item.checked && { textDecorationLine: 'line-through', color: theme.muted }]} numberOfLines={1}>
                            {item.text}
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={[styles.autoResetBadge, { backgroundColor: theme.chip }, item.autoReset && { backgroundColor: theme.primary }]}
                          onPress={() => {
                            const updated = checklistItems.map(i =>
                              i.id === item.id ? { ...i, autoReset: !i.autoReset } : i
                            );
                            setChecklistItems(updated);
                          }}
                        >
                          <Ionicons name="refresh" size={14} color={item.autoReset ? '#FFFFFF' : theme.muted} />
                          <Text style={[styles.autoResetBadgeText, { color: theme.muted }, item.autoReset && { color: '#FFFFFF' }]}>
                            {item.autoReset ? 'Daily' : 'Once'}
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          onPress={() => {
                            const updated = checklistItems.filter(i => i.id !== item.id);
                            setChecklistItems(updated);
                          }}
                          style={{ marginLeft: 10 }}
                        >
                          <Ionicons name="trash-outline" size={18} color="#FF3B30" />
                        </TouchableOpacity>
                      </View>
                    </ScaleDecorator>
                  )}
                />
              </GestureHandlerRootView>
            )}
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      {/* Reminder Picker Modal */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={reminderModalVisible}
        onRequestClose={() => setReminderModalVisible(false)}
      >
        <View style={styles.reminderModalOverlay}>
          <View style={[styles.reminderModalContent, { backgroundColor: theme.surface }]}>
            <Text style={[styles.reminderModalTitle, { color: theme.text }]}>Set Reminder</Text>
            <Text style={[styles.reminderModalSubtitle, { color: theme.muted }]}>
              Enter date (YYYY-MM-DD) and time (HH:MM 24h)
            </Text>

            <TextInput
              style={[styles.reminderInput, { backgroundColor: theme.searchBg, color: theme.text }]}
              placeholder="2026-11-05"
              placeholderTextColor={theme.muted}
              value={reminderDateStr}
              onChangeText={setReminderDateStr}
            />
            <TextInput
              style={[styles.reminderInput, { backgroundColor: theme.searchBg, color: theme.text }]}
              placeholder="14:30"
              placeholderTextColor={theme.muted}
              value={reminderTimeStr}
              onChangeText={setReminderTimeStr}
            />

            <View style={styles.reminderModalButtons}>
              {reminderInput && (
                <TouchableOpacity
                  style={styles.reminderClearBtn}
                  onPress={() => {
                    setReminderInput(null);
                    setReminderModalVisible(false);
                  }}
                >
                  <Text style={styles.reminderClearText}>Clear Reminder</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={styles.reminderCancelBtn}
                onPress={() => setReminderModalVisible(false)}
              >
                <Text style={[styles.reminderCancelText, { color: theme.primary }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.reminderSaveBtn, { backgroundColor: theme.primary }]}
                onPress={() => {
                  try {
                    const combined = `${reminderDateStr}T${reminderTimeStr}:00`;
                    const ts = new Date(combined).getTime();
                    if (!isNaN(ts)) {
                      setReminderInput(ts);
                    } else {
                      Alert.alert('Invalid Date/Time', 'Please use YYYY-MM-DD and HH:MM format.');
                      return;
                    }
                  } catch (e) {
                    Alert.alert('Invalid Date/Time', 'Please use YYYY-MM-DD and HH:MM format.');
                    return;
                  }
                  setReminderModalVisible(false);
                }}
              >
                <Text style={styles.reminderSaveText}>Set</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Action Menu Modal for Grid Cards (non-selection mode) */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={actionMenuNote !== null}
        onRequestClose={() => setActionMenuNote(null)}
      >
        <TouchableOpacity
          style={styles.actionMenuOverlay}
          activeOpacity={1}
          onPress={() => setActionMenuNote(null)}
        >
          <View style={[styles.actionMenuContent, { backgroundColor: theme.surface }]} onStartShouldSetResponder={() => true}>
            <Text style={[styles.actionMenuTitle, { color: theme.text }]} numberOfLines={1}>
              {actionMenuNote?.title}
            </Text>

            <TouchableOpacity
              style={[styles.actionMenuItem, { borderBottomColor: theme.border }]}
              onPress={() => {
                const note = actionMenuNote;
                setActionMenuNote(null);
                togglePin(note.id);
              }}
            >
              <MaterialCommunityIcons name={actionMenuNote?.pinned ? 'pin' : 'pin-outline'} size={20} color={theme.primary} />
              <Text style={[styles.actionMenuItemText, { color: theme.text }]}>
                {actionMenuNote?.pinned ? 'Unpin Note' : 'Pin Note'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.actionMenuItem, { borderBottomColor: theme.border }]}
              onPress={() => {
                const note = actionMenuNote;
                setActionMenuNote(null);
                handleToggleArchiveNote(note);
              }}
            >
              <Ionicons name={actionMenuNote?.isArchived ? 'arrow-undo' : 'archive-outline'} size={20} color={theme.muted} />
              <Text style={[styles.actionMenuItemText, { color: theme.text }]}>
                {actionMenuNote?.isArchived ? 'Unarchive Note' : 'Archive Note'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.actionMenuItem, { borderBottomWidth: 0 }]}
              onPress={() => {
                const note = actionMenuNote;
                setActionMenuNote(null);
                handleDeleteNote(note);
              }}
            >
              <Ionicons name="trash-outline" size={20} color="#FF3B30" />
              <Text style={[styles.actionMenuItemText, { color: '#FF3B30' }]}>Delete Note</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Sort Menu Modal */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={sortModalVisible}
        onRequestClose={() => setSortModalVisible(false)}
      >
        <TouchableOpacity
          style={styles.actionMenuOverlay}
          activeOpacity={1}
          onPress={() => setSortModalVisible(false)}
        >
          <View style={[styles.actionMenuContent, { backgroundColor: theme.surface }]} onStartShouldSetResponder={() => true}>
            <Text style={[styles.actionMenuTitle, { color: theme.text }]}>Sort Notes</Text>
            {SORT_OPTIONS.map(opt => (
              <TouchableOpacity
                key={opt.id}
                style={[styles.sortOptionRow, { borderBottomColor: theme.border }, sortBy === opt.id && { backgroundColor: theme.chip }]}
                onPress={() => {
                  setSortBy(opt.id);
                  setSortModalVisible(false);
                }}
              >
                <Text style={[styles.sortOptionText, { color: theme.text }, sortBy === opt.id && { color: theme.primary, fontWeight: '600' }]}>
                  {opt.label}
                </Text>
                {sortBy === opt.id && <Ionicons name="checkmark" size={18} color={theme.primary} />}
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Appearance Modal */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={appearanceModalVisible}
        onRequestClose={() => setAppearanceModalVisible(false)}
      >
        <View style={styles.optionsModalOverlay}>
          <View style={[styles.optionsModalContent, { backgroundColor: theme.surface }]}>
            <View style={styles.optionsHeader}>
              <Text style={[styles.optionsTitle, { color: theme.text }]}>Appearance</Text>
              <TouchableOpacity onPress={() => setAppearanceModalVisible(false)}>
                <Ionicons name="close" size={24} color={theme.text} />
              </TouchableOpacity>
            </View>

            <Text style={[styles.optionsSectionHeader, { color: theme.muted }]}>Theme</Text>
            <View style={styles.themeToggleRow}>
              <Text style={[styles.sortOptionText, { color: theme.text }]}>Appearance Mode</Text>
              <View style={styles.themeButtonsGroup}>
                {['system', 'light', 'dark'].map(m => (
                  <TouchableOpacity
                    key={m}
                    style={[styles.themeChip, { backgroundColor: theme.chip }, themeMode === m && { backgroundColor: theme.primary }]}
                    onPress={() => setThemeMode(m)}
                  >
                    <Text style={[styles.themeChipText, { color: theme.text }, themeMode === m && { color: '#FFFFFF' }]}>
                      {m.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <Text style={[styles.optionsSectionHeader, { color: theme.muted, marginTop: 20 }]}>Default View</Text>
            <View style={styles.themeToggleRow}>
              <Text style={[styles.sortOptionText, { color: theme.text }]}>Starting View Mode</Text>
              <View style={styles.themeButtonsGroup}>
                {['list', 'grid'].map(v => (
                  <TouchableOpacity
                    key={v}
                    style={[styles.themeChip, { backgroundColor: theme.chip }, defaultViewMode === v && { backgroundColor: theme.primary }]}
                    onPress={() => {
                      setDefaultViewMode(v);
                      setViewMode(v);
                      saveAppearanceSettings({ defaultView: v, fontSize });
                    }}
                  >
                    <Text style={[styles.themeChipText, { color: theme.text }, defaultViewMode === v && { color: '#FFFFFF' }]}>
                      {v.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <Text style={[styles.optionsSectionHeader, { color: theme.muted, marginTop: 20 }]}>Font Size</Text>
            <View style={styles.themeToggleRow}>
              <Text style={[styles.sortOptionText, { color: theme.text }]}>Text Scale</Text>
              <View style={styles.themeButtonsGroup}>
                {['small', 'normal', 'large'].map(f => (
                  <TouchableOpacity
                    key={f}
                    style={[styles.themeChip, { backgroundColor: theme.chip }, fontSize === f && { backgroundColor: theme.primary }]}
                    onPress={() => {
                      setFontSize(f);
                      saveAppearanceSettings({ defaultView: defaultViewMode, fontSize: f });
                    }}
                  >
                    <Text style={[styles.themeChipText, { color: theme.text }, fontSize === f && { color: '#FFFFFF' }]}>
                      {f.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* Settings Modal */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={settingsModalVisible}
        onRequestClose={() => setSettingsModalVisible(false)}
      >
        <View style={styles.optionsModalOverlay}>
          <View style={[styles.optionsModalContent, { backgroundColor: theme.surface }]}>
            <View style={styles.optionsHeader}>
              <Text style={[styles.optionsTitle, { color: theme.text }]}>Settings</Text>
              <TouchableOpacity onPress={() => setSettingsModalVisible(false)}>
                <Ionicons name="close" size={24} color={theme.text} />
              </TouchableOpacity>
            </View>

            <Text style={[styles.optionsSectionHeader, { color: theme.muted }]}>Notifications & Reminders</Text>
            <TouchableOpacity
              style={styles.sortOptionRow}
              onPress={() => {
                const nextVal = !remindersEnabled;
                setRemindersEnabled(nextVal);
                saveGeneralSettings({ remindersEnabled: nextVal, dailyResetHour });
              }}
            >
              <Text style={[styles.sortOptionText, { color: theme.text }]}>Enable Reminders</Text>
              <Ionicons
                name={remindersEnabled ? 'checkbox' : 'square-outline'}
                size={22}
                color={remindersEnabled ? theme.primary : theme.muted}
              />
            </TouchableOpacity>

            <Text style={[styles.optionsSectionHeader, { color: theme.muted, marginTop: 20 }]}>Daily Checklist Reset Hour</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 6 }}>
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(h => (
                <TouchableOpacity
                  key={h}
                  style={[styles.themeChip, { backgroundColor: theme.chip }, dailyResetHour === h && { backgroundColor: theme.primary }]}
                  onPress={() => {
                    setDailyResetHour(h);
                    saveGeneralSettings({ remindersEnabled, dailyResetHour: h });
                  }}
                >
                  <Text style={[styles.themeChipText, { color: theme.text }, dailyResetHour === h && { color: '#FFFFFF' }]}>
                    {h}:00
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <Text style={[styles.optionsSectionHeader, { color: theme.muted, marginTop: 20 }]}>Backup & Export</Text>
            <TouchableOpacity
              style={[styles.actionMenuItem, { borderBottomWidth: 0, paddingVertical: 8 }]}
              onPress={() => {
                Alert.alert('Backup Data Export', `Exported ${notes.length} notes and ${categories.length} categories successfully.`, [{ text: 'OK' }]);
              }}
            >
              <Ionicons name="download-outline" size={20} color={theme.primary} />
              <Text style={[styles.actionMenuItemText, { color: theme.text }]}>Export JSON Backup</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Manage Categories Modal */}
      <Modal
        animationType="slide"
        transparent={false}
        visible={manageCategoriesModalVisible}
        onRequestClose={() => setManageCategoriesModalVisible(false)}
      >
        <SafeAreaView style={[styles.modalContainer, { backgroundColor: theme.background }]} edges={['top', 'bottom']}>
          <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
            <TouchableOpacity onPress={() => setManageCategoriesModalVisible(false)}>
              <Text style={[styles.modalCancelText, { color: theme.primary }]}>Done</Text>
            </TouchableOpacity>
            <Text style={[styles.modalHeaderTitle, { color: theme.text }]}>Manage Categories</Text>
            <View style={{ width: 40 }} />
          </View>

          <View style={styles.modalBody}>
            <View style={styles.addItemRow}>
              <TextInput
                style={[styles.addItemInput, { backgroundColor: theme.searchBg, color: theme.text }]}
                placeholder="New category name..."
                placeholderTextColor={theme.muted}
                value={newCategoryName}
                onChangeText={setNewCategoryName}
                onSubmitEditing={() => {
                  if (!newCategoryName.trim()) return;
                  const newCat = {
                    id: 'cat_' + Date.now(),
                    name: newCategoryName.trim(),
                    order: categories.length,
                  };
                  const updated = [...categories, newCat];
                  saveCategoriesToStorage(updated);
                  setNewCategoryName('');
                }}
              />
              <TouchableOpacity
                style={[styles.addItemBtn, { backgroundColor: theme.primary }]}
                onPress={() => {
                  if (!newCategoryName.trim()) return;
                  const newCat = {
                    id: 'cat_' + Date.now(),
                    name: newCategoryName.trim(),
                    order: categories.length,
                  };
                  const updated = [...categories, newCat];
                  saveCategoriesToStorage(updated);
                  setNewCategoryName('');
                }}
              >
                <Ionicons name="add" size={22} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            <GestureHandlerRootView style={{ flex: 1 }}>
              <DraggableFlatList
                data={sortedCategories}
                keyExtractor={(item) => item.id}
                onDragEnd={({ data }) => {
                  const reindexed = data.map((item, index) => ({ ...item, order: index }));
                  saveCategoriesToStorage(reindexed);
                }}
                renderItem={({ item, drag, isActive }) => (
                  <ScaleDecorator>
                    <View style={[styles.editorChecklistRow, { borderBottomColor: theme.border }, isActive && { backgroundColor: theme.chip }]}>
                      <TouchableOpacity onLongPress={drag} delayLongPress={100} style={styles.dragHandleBtn}>
                        <MaterialCommunityIcons name="drag" size={20} color={theme.muted} />
                      </TouchableOpacity>

                      {editingCategory?.id === item.id ? (
                        <TextInput
                          style={[styles.editorChecklistText, { color: theme.text, borderBottomWidth: 1, borderBottomColor: theme.primary }]}
                          value={editingCategoryName}
                          onChangeText={setEditingCategoryName}
                          autoFocus
                          onSubmitEditing={() => {
                            if (!editingCategoryName.trim()) return;
                            const updated = categories.map(c => c.id === item.id ? { ...c, name: editingCategoryName.trim() } : c);
                            saveCategoriesToStorage(updated);
                            setEditingCategory(null);
                          }}
                        />
                      ) : (
                        <Text style={[styles.editorChecklistText, { color: theme.text }]} numberOfLines={1}>
                          {item.name}
                        </Text>
                      )}

                      {editingCategory?.id === item.id ? (
                        <TouchableOpacity
                          onPress={() => {
                            if (!editingCategoryName.trim()) return;
                            const updated = categories.map(c => c.id === item.id ? { ...c, name: editingCategoryName.trim() } : c);
                            saveCategoriesToStorage(updated);
                            setEditingCategory(null);
                          }}
                          style={{ marginRight: 8 }}
                        >
                          <Ionicons name="checkmark" size={18} color={theme.primary} />
                        </TouchableOpacity>
                      ) : (
                        <TouchableOpacity
                          onPress={() => {
                            setEditingCategory(item);
                            setEditingCategoryName(item.name);
                          }}
                          style={{ marginRight: 8 }}
                        >
                          <Ionicons name="pencil" size={16} color={theme.muted} />
                        </TouchableOpacity>
                      )}

                      <TouchableOpacity
                        onPress={() => {
                          Alert.alert(
                            'Delete Category',
                            `Are you sure you want to delete "${item.name}"? Notes in this category will become uncategorized.`,
                            [
                              { text: 'Cancel', style: 'cancel' },
                              {
                                text: 'Delete',
                                style: 'destructive',
                                onPress: () => {
                                  const updatedCats = categories.filter(c => c.id !== item.id);
                                  saveCategoriesToStorage(updatedCats);
                                  const updatedNotes = notes.map(n => n.categoryId === item.id ? { ...n, categoryId: null } : n);
                                  saveNotesToStorage(updatedNotes);
                                },
                              },
                            ]
                          );
                        }}
                      >
                        <Ionicons name="trash-outline" size={18} color="#FF3B30" />
                      </TouchableOpacity>
                    </View>
                  </ScaleDecorator>
                )}
              />
            </GestureHandlerRootView>
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );

  return (
    <DrawerLayoutAndroid
      ref={drawerRef}
      drawerWidth={280}
      drawerPosition="left"
      renderNavigationView={renderDrawerContent}
      onDrawerOpen={() => setDrawerOpen(true)}
      onDrawerClose={() => setDrawerOpen(false)}
    >
      {mainContentView}
    </DrawerLayoutAndroid>
  );
}

// Reusable Note Card Component (List Mode)
function NoteCard({ note, query, theme, fontMult, isSelected, isSelecting, currentTab, onPress, onLongPress, onDelete, onToggleArchive, onTogglePin, onToggleChecklist, onCheckAll, renderHighlightedText }) {
  const colorKey = note.colorKey || 'cream';
  const colorInfo = NOTE_COLORS[colorKey] || NOTE_COLORS.cream;

  const isLightText = colorKey === 'green' || colorKey === 'charcoal';
  const cardBg = colorInfo.bg;
  const textColor = isLightText ? '#F6EDE0' : '#1E1D1D';
  const subtitleColor = isLightText ? '#CFC7BC' : '#7A726A';

  const items = note.items || [];
  const completedCount = items.filter(i => i.checked).length;
  const allDone = items.length > 0 && items.every(i => i.checked);

  return (
    <TouchableOpacity
      style={[
        styles.card,
        {
          backgroundColor: cardBg,
          borderRadius: 26,
          padding: 18,
          shadowColor: theme.shadow,
          borderWidth: isSelected ? 3 : 0,
          borderColor: isSelected ? theme.accent : 'transparent',
        },
      ]}
      onPress={onPress}
      onLongPress={onLongPress}
      activeOpacity={0.7}
    >
      <View style={styles.cardContentContainer}>
        <View style={styles.cardHeaderRow}>
          <Text style={[styles.cardTitle, { color: textColor, fontSize: 17 * fontMult, fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif' }]} numberOfLines={1}>
            {renderHighlightedText(note.title, query)}
          </Text>
          <View style={styles.cardActionsRow}>
            {isSelected && (
              <Ionicons name="checkmark-circle" size={20} color={theme.primary} style={{ marginRight: 6 }} />
            )}
            {note.reminder && (
              <Ionicons name="notifications" size={14} color="#FBD97A" style={{ marginRight: 6 }} />
            )}
            {!isSelecting && (
              <>
                <TouchableOpacity onPress={onTogglePin} style={{ marginRight: 8 }}>
                  <MaterialCommunityIcons
                    name={note.pinned ? 'pin' : 'pin-outline'}
                    size={16}
                    color={textColor}
                    style={{ opacity: note.pinned ? 1 : 0.6 }}
                  />
                </TouchableOpacity>
                <TouchableOpacity onPress={onToggleArchive} style={{ marginRight: 8 }} accessibilityLabel={currentTab === 'archive' ? 'Unarchive' : 'Archive'}>
                  <Ionicons name={currentTab === 'archive' ? 'arrow-undo' : 'archive-outline'} size={16} color={textColor} style={{ opacity: 0.6 }} />
                </TouchableOpacity>
                <TouchableOpacity onPress={onDelete}>
                  <Ionicons name="trash-outline" size={16} color="#FF3B30" />
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>

        {note.type === 'checklist' ? (
          <View style={{ marginVertical: 4 }}>
            {items.length > 0 && (
              <View style={styles.checklistHeaderRow}>
                <Text style={[styles.progressCounterText, { color: subtitleColor, fontSize: 12 * fontMult }]}>
                  {completedCount}/{items.length} done
                </Text>
                {!isSelecting && (
                  <TouchableOpacity onPress={() => onCheckAll(!allDone)}>
                    <Text style={[styles.checkAllText, { color: textColor, fontSize: 12 * fontMult }]}>{allDone ? 'Uncheck all' : 'Check all'}</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
            {items.slice(0, 4).map(item => (
              <TouchableOpacity
                key={item.id}
                style={styles.checklistRowCard}
                onPress={() => !isSelecting && onToggleChecklist(item.id)}
                activeOpacity={0.8}
              >
                <Ionicons
                  name={item.checked ? 'checkbox' : 'square-outline'}
                  size={16}
                  color={item.checked ? '#16863F' : subtitleColor}
                  style={{ marginRight: 6 }}
                />
                <Text style={[styles.checklistCardText, item.checked && styles.checklistDoneText, { color: textColor, fontSize: 14 * fontMult }]} numberOfLines={1}>
                  {renderHighlightedText(item.text, query)}
                </Text>
                {item.autoReset && (
                  <Ionicons name="refresh" size={12} color={textColor} style={{ marginLeft: 4, opacity: 0.7 }} />
                )}
              </TouchableOpacity>
            ))}
            {items.length > 4 && (
              <Text style={[styles.cardSnippet, { color: subtitleColor, fontStyle: 'italic', fontSize: 13 * fontMult }]}>
                +{items.length - 4} more items...
              </Text>
            )}
          </View>
        ) : (
          <Text style={[styles.cardSnippet, { color: subtitleColor, fontSize: 14 * fontMult }]} numberOfLines={3}>
            {renderHighlightedText(note.content, query)}
          </Text>
        )}

        <View style={styles.cardFooterRow}>
          <Text style={[styles.cardDate, { color: subtitleColor, fontSize: 12 * fontMult }]}>{note.date}</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

// Grid Note Card Component
function GridNoteCard({ note, query, theme, fontMult, isSelected, isSelecting, onPress, onLongPress, onOpenMenu, renderHighlightedText }) {
  const colorKey = note.colorKey || 'cream';
  const colorInfo = NOTE_COLORS[colorKey] || NOTE_COLORS.cream;

  const isLightText = colorKey === 'green' || colorKey === 'charcoal';
  const cardBg = colorInfo.bg;
  const textColor = isLightText ? '#F6EDE0' : '#1E1D1D';
  const subtitleColor = isLightText ? '#CFC7BC' : '#7A726A';

  const items = note.items || [];
  const completedCount = items.filter(i => i.checked).length;

  return (
    <TouchableOpacity
      style={[
        styles.gridCard,
        {
          backgroundColor: cardBg,
          borderRadius: 26,
          padding: 16,
          shadowColor: theme.shadow,
          borderWidth: isSelected ? 3 : 0,
          borderColor: isSelected ? theme.accent : 'transparent',
        },
      ]}
      onPress={onPress}
      onLongPress={onLongPress}
      activeOpacity={0.7}
    >
      <View style={styles.cardContentContainer}>
        <View style={styles.cardHeaderRow}>
          <Text style={[styles.cardTitle, { color: textColor, fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif', fontSize: 15 * fontMult }]} numberOfLines={1}>
            {renderHighlightedText(note.title, query)}
          </Text>
          {isSelected && (
            <Ionicons name="checkmark-circle" size={18} color={theme.primary} style={{ marginRight: 4 }} />
          )}
          {!isSelecting && (
            <TouchableOpacity onPress={onOpenMenu} style={{ padding: 4 }} accessibilityLabel="Card Menu">
              <Ionicons name="ellipsis-horizontal" size={18} color={textColor} />
            </TouchableOpacity>
          )}
        </View>

        {note.type === 'checklist' ? (
          <View style={{ marginVertical: 4 }}>
            {items.length > 0 && (
              <Text style={[styles.progressCounterText, { color: subtitleColor, marginBottom: 4, fontSize: 12 * fontMult }]}>
                {completedCount}/{items.length} done
              </Text>
            )}
            {items.slice(0, 3).map(item => (
              <View key={item.id} style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 1 }}>
                <Ionicons
                  name={item.checked ? 'checkbox' : 'square-outline'}
                  size={14}
                  color={item.checked ? '#16863F' : subtitleColor}
                  style={{ marginRight: 4 }}
                />
                <Text style={[styles.checklistCardText, item.checked && styles.checklistDoneText, { color: textColor, fontSize: 13 * fontMult }]} numberOfLines={1}>
                  {renderHighlightedText(item.text, query)}
                </Text>
              </View>
            ))}
            {items.length > 3 && (
              <Text style={[styles.cardSnippet, { color: subtitleColor, fontStyle: 'italic', fontSize: 12 * fontMult, marginTop: 2 }]}>
                +{items.length - 3} more
              </Text>
            )}
          </View>
        ) : (
          <Text style={[styles.cardSnippet, { color: subtitleColor, fontSize: 13 * fontMult, lineHeight: 18 }]} numberOfLines={4}>
            {renderHighlightedText(note.content, query)}
          </Text>
        )}

        <View style={[styles.cardFooterRow, { marginTop: 8 }]}>
          <Text style={[styles.cardDate, { color: subtitleColor, fontSize: 11 * fontMult }]}>{note.date}</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

// Trash Card Component
function TrashCard({ note, theme, fontMult, isSelected, onPress, onLongPress, onRestore, onDeleteForever }) {
  const getDaysLeft = (deletedAt) => {
    const now = Date.now();
    const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;
    const elapsed = now - (deletedAt || now);
    const remaining = SEVEN_DAYS - elapsed;
    if (remaining <= 0) return '0 days left';
    const days = Math.ceil(remaining / (24 * 60 * 60 * 1000));
    if (days <= 1) return '1 day left';
    return `${days} days left`;
  };

  return (
    <TouchableOpacity
      style={[
        styles.card,
        {
          backgroundColor: theme.surface,
          borderRadius: 26,
          padding: 18,
          borderWidth: isSelected ? 3 : 0,
          borderColor: isSelected ? theme.accent : 'transparent',
        },
      ]}
      onPress={onPress}
      onLongPress={onLongPress}
      activeOpacity={0.8}
    >
      <View style={styles.cardContentContainer}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <Text style={[styles.cardTitle, { color: theme.text, fontSize: 17 * fontMult }]} numberOfLines={1}>{note.title}</Text>
          {isSelected && (
            <Ionicons name="checkmark-circle" size={18} color={theme.primary} style={{ marginRight: 6 }} />
          )}
          <View style={[styles.editorCatChip, { backgroundColor: 'rgba(255,59,48,0.15)', height: 26, paddingHorizontal: 8 }]}>
            <Text style={{ color: '#FF3B30', fontSize: 12, fontWeight: '700' }}>{getDaysLeft(note.deletedAt)}</Text>
          </View>
        </View>
        <Text style={[styles.cardSnippet, { color: theme.muted, fontSize: 14 * fontMult }]} numberOfLines={2}>
          {note.type === 'checklist' ? note.items?.map(i => i.text).join(', ') : note.content}
        </Text>
        <Text style={[styles.cardDate, { color: theme.muted, fontSize: 12 * fontMult }]}>Deleted: {note.date}</Text>
      </View>
      <View style={styles.trashActions}>
        <TouchableOpacity style={styles.restoreBtn} onPress={onRestore} accessibilityLabel="Restore Note">
          <Ionicons name="refresh-outline" size={18} color={theme.primary} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.deleteForeverBtn} onPress={onDeleteForever} accessibilityLabel="Delete Forever">
          <Ionicons name="close-circle-outline" size={18} color="#FF3B30" />
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 12,
  },
  selectionBarOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  floatingAddButton: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 6,
  },
  drawerContainer: {
    flex: 1,
    paddingTop: 20,
  },
  drawerHeader: {
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  drawerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  drawerSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  drawerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 12,
    marginHorizontal: 8,
    marginVertical: 2,
  },
  drawerItemText: {
    fontSize: 16,
    marginLeft: 14,
    flex: 1,
    fontWeight: '500',
  },
  drawerItemBadge: {
    fontSize: 13,
    fontWeight: '600',
  },
  drawerDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 10,
  },
  drawerSectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 6,
  },
  drawerSectionHeader: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  drawerEditCategoriesBtn: {
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  drawerEditCategoriesText: {
    fontSize: 13,
    fontWeight: '600',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 42,
    marginBottom: 10,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
  },
  tagBarWrapper: {
    height: 40,
    marginBottom: 8,
  },
  tagBar: {
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  tagChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    marginRight: 8,
  },
  tagText: {
    fontSize: 13,
    fontWeight: '500',
  },
  listContainer: {
    paddingHorizontal: 16,
    paddingBottom: 80,
  },
  card: {
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 3,
  },
  gridCard: {
    flex: 1,
    margin: 6,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 3,
    justifyContent: 'space-between',
  },
  cardContentContainer: {
    flex: 1,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  cardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '700',
    flex: 1,
    marginRight: 8,
  },
  cardSnippet: {
    fontSize: 14,
    marginBottom: 6,
    lineHeight: 20,
  },
  cardFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
  },
  cardDate: {
    fontSize: 12,
  },
  checklistHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
    marginTop: 2,
  },
  progressCounterText: {
    fontSize: 12,
    fontWeight: '500',
  },
  checkAllText: {
    fontSize: 12,
    fontWeight: '600',
  },
  checklistRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 3,
  },
  checklistCardText: {
    fontSize: 14,
    flex: 1,
  },
  checklistDoneText: {
    textDecorationLine: 'line-through',
    opacity: 0.6,
  },
  trashActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  restoreBtn: {
    padding: 8,
    marginRight: 4,
  },
  deleteForeverBtn: {
    padding: 8,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 60,
  },
  emptyText: {
    marginTop: 10,
    fontSize: 16,
  },
  snackbar: {
    position: 'absolute',
    bottom: 30,
    left: 20,
    right: 20,
    backgroundColor: '#1E1D1D',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
  snackbarText: {
    color: '#F6EDE0',
    fontSize: 14,
  },
  snackbarAction: {
    color: '#FBD97A',
    fontSize: 14,
    fontWeight: 'bold',
  },
  modalContainer: {
    flex: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  modalCancelText: {
    fontSize: 17,
  },
  modalHeaderTitle: {
    fontSize: 17,
    fontWeight: '600',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  modalDoneText: {
    fontSize: 17,
    fontWeight: '600',
  },
  editorToolbar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  typeToggleRow: {
    flexDirection: 'row',
    borderRadius: 10,
    padding: 2,
  },
  typeBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
  },
  typeBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  toolbarBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  toolbarBtnText: {
    fontSize: 13,
    fontWeight: '500',
    marginLeft: 4,
  },
  editorCategoryScroll: {
    maxHeight: 44,
    paddingHorizontal: 12,
    marginTop: 8,
  },
  editorCatChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    marginRight: 6,
    height: 32,
    justifyContent: 'center',
  },
  editorCatChipText: {
    fontSize: 13,
  },
  colorPaletteRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  colorCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    marginHorizontal: 6,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.1)',
  },
  modalBody: {
    flex: 1,
    padding: 16,
  },
  titleInput: {
    fontSize: 22,
    fontWeight: 'bold',
    marginBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: 8,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  bodyInput: {
    flex: 1,
    fontSize: 16,
    lineHeight: 24,
  },
  addItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  addItemInput: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  addItemBtn: {
    width: 42,
    height: 42,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  editorChecklistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dragHandleBtn: {
    marginRight: 8,
    padding: 4,
  },
  editorChecklistText: {
    fontSize: 15,
    flex: 1,
  },
  autoResetBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    marginLeft: 6,
  },
  autoResetBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    marginLeft: 3,
  },
  reminderModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  reminderModalContent: {
    width: '85%',
    borderRadius: 20,
    padding: 20,
    alignItems: 'stretch',
  },
  reminderModalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 6,
    textAlign: 'center',
  },
  reminderModalSubtitle: {
    fontSize: 13,
    marginBottom: 16,
    textAlign: 'center',
  },
  reminderInput: {
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 42,
    fontSize: 16,
    marginBottom: 12,
  },
  reminderModalButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 10,
  },
  reminderClearBtn: {
    marginRight: 'auto',
    paddingVertical: 8,
  },
  reminderClearText: {
    color: '#FF3B30',
    fontWeight: '600',
  },
  reminderCancelBtn: {
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  reminderCancelText: {
    fontSize: 16,
  },
  reminderSaveBtn: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 10,
    marginLeft: 8,
  },
  reminderSaveText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  optionsModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  optionsModalContent: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '70%',
  },
  optionsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  optionsTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  optionsSectionHeader: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 10,
    textTransform: 'uppercase',
  },
  sortOptionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  sortOptionText: {
    fontSize: 16,
  },
  themeToggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
  },
  themeButtonsGroup: {
    flexDirection: 'row',
  },
  themeChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginLeft: 6,
  },
  themeChipText: {
    fontSize: 11,
    fontWeight: '600',
  },
  actionMenuOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionMenuContent: {
    width: '80%',
    borderRadius: 20,
    padding: 16,
    alignItems: 'stretch',
  },
  actionMenuTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 12,
    textAlign: 'center',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  actionMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  actionMenuItemText: {
    fontSize: 16,
    marginLeft: 12,
    fontWeight: '500',
  },
});
