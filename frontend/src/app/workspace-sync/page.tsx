'use client';

import apiClient, { getErrorMessage } from '@/lib/api/client';
import { useCooldown, cooldownSecondsFromError } from '@/hooks/useCooldown';
import CooldownNotice from '@/components/sync/CooldownNotice';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import AppLayout from '@/components/layout/AppLayout';
import { usePermissions } from '@/hooks/usePermissions';
import {
  FolderSync,
  FileSpreadsheet,
  RefreshCw,
  Check,
  Link2,
  AlertCircle,
  Plus,
  Trash2,
  Clock,
  Users,
  FolderPlus,
  Cloud,
  X,
  Maximize2,
  ExternalLink,
  Upload
} from 'lucide-react';

interface Organization {
  id: string;
  name: string;
  role: 'admin' | 'manager' | 'member' | 'adviser';
}

interface Workspace {
  id: string;
  name: string;
  root_folder_id: string;
  root_folder_name: string;
  sync_status: string;
  last_synced_at: string;
  sheet_count: number;
  task_count: number;
}

interface DriveFolder {
  id: string;
  name: string;
}

interface DriveSheet {
  id: string;
  name: string;
  modifiedTime: string;
}

interface SyncedSheet {
  id: string;
  sheet_id: string;
  sheet_name: string;
  sync_status: string;
  last_synced_at: string;
  task_count: number;
}

export default function WorkspaceSyncPage() {
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [selectedOrg, setSelectedOrg] = useState<Organization | null>(null);
  const [mounted, setMounted] = useState(false);

  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [selectedWorkspace, setSelectedWorkspace] = useState<Workspace | null>(null);
  const [driveSheets, setDriveSheets] = useState<DriveSheet[]>([]);
  const [syncedSheets, setSyncedSheets] = useState<SyncedSheet[]>([]);
  const [syncing, setSyncing] = useState(false);
  const syncCooldown = useCooldown();
  const [error, setError] = useState('');

  // Create workspace modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [driveFolders, setDriveFolders] = useState<DriveFolder[]>([]);
  const [newFolderId, setNewFolderId] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [createNewFolder, setCreateNewFolder] = useState(false);
  const [newFolderInput, setNewFolderInput] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);

  // Connect sheet modal
  const [showConnectSheet, setShowConnectSheet] = useState(false);
  const [selectedSheetId, setSelectedSheetId] = useState('');
  const [selectedSheetName, setSelectedSheetName] = useState('');
  const [allSheets, setAllSheets] = useState<DriveSheet[]>([]);
  const [createNewSheet, setCreateNewSheet] = useState(false);
  const [newSheetName, setNewSheetName] = useState('');
  const [creatingSheet, setCreatingSheet] = useState(false);

  // Import teams state
  const [importingSheetId, setImportingSheetId] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState('');

  // Embedded sheet viewer modal
  const [showEmbeddedSheet, setShowEmbeddedSheet] = useState(false);
  const [embeddedSheetId, setEmbeddedSheetId] = useState('');
  const [embeddedSheetName, setEmbeddedSheetName] = useState('');

  // Role-based permissions
  const permissions = usePermissions(selectedOrg?.role);

  // Load user and orgs from localStorage
  useEffect(() => {
    const storedUser = localStorage.getItem('user');
    const storedOrgs = localStorage.getItem('organizations');
    const storedSelectedOrg = localStorage.getItem('selectedOrganization');

    if (storedUser) setUser(JSON.parse(storedUser));
    if (storedOrgs) setOrganizations(JSON.parse(storedOrgs));
    if (storedSelectedOrg) setSelectedOrg(JSON.parse(storedSelectedOrg));

    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const token = localStorage.getItem('token');
    if (!token) {
      router.push('/');
      return;
    }

    if (!user) {
      apiClient.get('/auth/me')
        .then(({ data }) => {
          const { organizations: orgs, ...userData } = data;
          setUser(userData);
          setOrganizations(orgs || []);
          if (orgs?.length > 0 && !selectedOrg) {
            setSelectedOrg(orgs[0]);
          }
        })
        .catch(err => console.error('Auth error:', err));
    }
  }, [mounted, router, user, selectedOrg]);

  useEffect(() => {
    if (selectedOrg) {
      fetchWorkspaces();
    }
  }, [selectedOrg?.id]);

  useEffect(() => {
    if (selectedWorkspace) {
      fetchWorkspaceDetails();
    }
  }, [selectedWorkspace?.id]);

  // All requests go through apiClient: auth header, 20s timeout, one automatic
  // retry for dropped GETs, and plain-language errors via getErrorMessage.

  const fetchWorkspaces = async () => {
    if (!selectedOrg) return;
    try {
      const { data } = await apiClient.get('/workspaces', { params: { organizationId: selectedOrg.id } });
      setWorkspaces(data.workspaces || []);
    } catch (err) {
      console.error('Error fetching workspaces:', err);
      setError(getErrorMessage(err, "Couldn't load workspaces. Please refresh and try again."));
    }
  };

  const fetchWorkspaceDetails = async () => {
    if (!selectedWorkspace) return;
    try {
      const { data } = await apiClient.get(`/workspaces/${selectedWorkspace.id}`);
      setSyncedSheets(data.sheets || []);

      const { data: sheetsData } = await apiClient.get(`/workspaces/${selectedWorkspace.id}/drive-sheets`);
      setDriveSheets(sheetsData.sheets || []);
    } catch (err) {
      console.error('Error fetching workspace details:', err);
      setError(getErrorMessage(err, "Couldn't load this workspace. Please try again."));
    }
  };

  const fetchAllSheets = async () => {
    try {
      const { data } = await apiClient.get('/sheets/list');
      setAllSheets(data.files || []);
    } catch (err) {
      console.error('Error fetching sheets:', err);
    }
  };

  const createNewSheetInWorkspace = async () => {
    if (!newSheetName.trim() || !selectedWorkspace) return;
    setCreatingSheet(true);
    try {
      // Use the template endpoint which creates proper task headers and moves to folder
      const { data } = await apiClient.post('/sheets/create-template', {
        title: newSheetName.trim(),
        folderId: selectedWorkspace.root_folder_id, // Move to workspace folder
        workspaceId: selectedWorkspace.id
      });
      setSelectedSheetId(data.spreadsheet.id);
      setSelectedSheetName(data.spreadsheet.name);
      setCreateNewSheet(false);
      setNewSheetName('');
      // Refresh sheet lists
      await fetchAllSheets();
      // Also refresh workspace details to pick up the new sheet
      await fetchWorkspaceDetails();
    } catch (err) {
      console.error('Error creating sheet:', err);
      setError(getErrorMessage(err, "Couldn't create the sheet. Check your connection and try again."));
    } finally {
      setCreatingSheet(false);
    }
  };

  const fetchDriveFolders = async () => {
    try {
      const { data } = await apiClient.get('/drive/files', {
        params: { q: "mimeType='application/vnd.google-apps.folder'" }
      });
      setDriveFolders(data.files || []);
    } catch (err) {
      console.error('Error fetching folders:', err);
    }
  };

  const createDriveFolder = async () => {
    if (!newFolderInput.trim()) return;
    setCreatingFolder(true);
    try {
      const { data } = await apiClient.post('/drive/folder', { name: newFolderInput.trim() });
      setNewFolderId(data.folder.id);
      setNewFolderName(data.folder.name);
      setCreateNewFolder(false);
      setNewFolderInput('');
      // Refresh folder list
      await fetchDriveFolders();
    } catch (err) {
      console.error('Error creating folder:', err);
      setError(getErrorMessage(err, "Couldn't create the folder. Check your connection and try again."));
    } finally {
      setCreatingFolder(false);
    }
  };

  const createWorkspace = async () => {
    if (!newFolderId || !newFolderName || !selectedOrg) return;
    try {
      await apiClient.post('/workspaces', {
        organizationId: selectedOrg.id,
        folderId: newFolderId,
        folderName: newFolderName
      });
      setShowCreateModal(false);
      setNewFolderId('');
      setNewFolderName('');
      fetchWorkspaces();
    } catch (err) {
      console.error('Error creating workspace:', err);
      setError(getErrorMessage(err, "Couldn't create the workspace. Check your connection and try again."));
    }
  };

  const connectSheet = async () => {
    if (!selectedWorkspace || !selectedSheetId) return;
    try {
      await apiClient.post(`/workspaces/${selectedWorkspace.id}/connect-sheet`, {
        sheetId: selectedSheetId,
        sheetName: selectedSheetName
      });
      setShowConnectSheet(false);
      setSelectedSheetId('');
      setSelectedSheetName('');
      fetchWorkspaceDetails();
      fetchWorkspaces();
    } catch (err) {
      console.error('Error connecting sheet:', err);
      setError(getErrorMessage(err, "Couldn't connect the sheet. Check your connection and try again."));
    }
  };

  const syncWorkspace = async () => {
    if (!selectedWorkspace || syncing || syncCooldown.active) return;
    setSyncing(true);
    setError('');
    try {
      const { data } = await apiClient.post(`/workspaces/${selectedWorkspace.id}/sync`);
      fetchWorkspaceDetails();
      fetchWorkspaces();
      // The server enforces a cooldown after each sync; show it right away
      syncCooldown.start(data?.cooldownSeconds ?? 0);
    } catch (err) {
      const wait = cooldownSecondsFromError(err);
      if (wait !== null) {
        syncCooldown.start(wait);
      } else {
        console.error('Error syncing:', err);
        setError(getErrorMessage(err, "Couldn't sync. Check your connection and try again."));
      }
    } finally {
      setSyncing(false);
    }
  };

  const deleteWorkspace = async (id: string) => {
    if (!confirm('Delete this workspace? All synced data will be removed.')) return;
    try {
      await apiClient.delete(`/workspaces/${id}`);
      setSelectedWorkspace(null);
      fetchWorkspaces();
    } catch (err) {
      console.error('Error deleting workspace:', err);
      setError(getErrorMessage(err, "Couldn't delete the workspace. Please try again."));
    }
  };

  const deleteSyncedSheet = async (sheetId: string) => {
    if (!confirm('Remove this synced sheet? Tasks synced from this sheet will be deleted.')) return;
    try {
      await apiClient.delete(`/workspaces/sheets/${sheetId}`);
      fetchWorkspaceDetails();
      fetchWorkspaces();
    } catch (err) {
      console.error('Error deleting synced sheet:', err);
      setError(getErrorMessage(err, "Couldn't remove the synced sheet. Please try again."));
    }
  };

  const importTeamsFromSheet = async (sheetId: string) => {
    if (!confirm('Import teams and members from this Google Sheet? This will create team groups on the Team Board.')) return;
    setImportingSheetId(sheetId);
    setError('');
    setImportSuccess('');
    try {
      const { data } = await apiClient.post(`/workspaces/sheets/${sheetId}/import-teams`);
      setImportSuccess(`Imported ${data.teamsCreated} teams with ${data.membersCreated} members! Go to the Boards page to see them.`);
    } catch (err) {
      console.error('Error importing teams:', err);
      setError(getErrorMessage(err, "Couldn't import teams from the sheet. Please try again."));
    } finally {
      setImportingSheetId(null);
    }
  };

  const formatDate = (dateString: string) => {
    if (!dateString) return 'Never';
    return new Date(dateString).toLocaleString();
  };

  const handleOrgChange = (org: Organization) => {
    setSelectedOrg(org);
    localStorage.setItem('selectedOrganization', JSON.stringify(org));
  };

  if (!mounted || !user) {
    return null;
  }

  return (
    <AppLayout
      user={user}
      organizations={organizations}
      selectedOrg={selectedOrg}
      onOrgChange={handleOrgChange}
    >
      <div className="p-6">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-800">Workspace Sync</h1>
            <p className="text-gray-500 text-sm">Connect Google Sheets as live task databases</p>
          </div>

          {permissions.canConnectWorkspace && (
            <button
              onClick={() => {
                fetchDriveFolders();
                setShowCreateModal(true);
              }}
              className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-green-500 to-emerald-600 text-white rounded-lg hover:opacity-90 transition shadow-md"
            >
              <Plus className="w-4 h-4" />
              Connect Workspace
            </button>
          )}
        </div>

        {error && (
          <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-red-700">
            <AlertCircle className="w-5 h-5" />
            {error}
            <button onClick={() => setError('')} className="ml-auto text-red-500 hover:text-red-700">×</button>
          </div>
        )}

        {importSuccess && (
          <div className="mb-4 p-4 bg-green-50 border border-green-200 rounded-lg flex items-center gap-2 text-green-700">
            <Check className="w-5 h-5" />
            {importSuccess}
            <button onClick={() => setImportSuccess('')} className="ml-auto text-green-500 hover:text-green-700">×</button>
          </div>
        )}

        <div className="grid grid-cols-12 gap-6">
          {/* Workspaces List */}
          <div className="col-span-4 bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
            <h2 className="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
              <Cloud className="w-5 h-5 text-blue-500" />
              Connected Workspaces
            </h2>

            {workspaces.length === 0 ? (
              <div className="text-center py-12 text-gray-400">
                <FolderSync className="w-12 h-12 mx-auto mb-3 opacity-50" />
                <p className="text-gray-500">No workspaces connected</p>
                <p className="text-sm mt-1 text-gray-400">Click "Connect Workspace" to start</p>
              </div>
            ) : (
              <div className="space-y-2">
                {workspaces.map(ws => (
                  <div
                    key={ws.id}
                    onClick={() => setSelectedWorkspace(ws)}
                    className={`p-4 rounded-lg cursor-pointer transition border ${selectedWorkspace?.id === ws.id
                      ? 'bg-blue-50 border-blue-300'
                      : 'bg-gray-50 hover:bg-gray-100 border-transparent'
                      }`}
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="font-medium text-gray-800">{ws.name}</h3>
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${ws.sync_status === 'active' ? 'bg-green-100 text-green-700' :
                        ws.sync_status === 'syncing' ? 'bg-blue-100 text-blue-700' :
                          'bg-red-100 text-red-700'
                        }`}>
                        {ws.sync_status}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-4 text-xs text-gray-500">
                      <span className="flex items-center gap-1">
                        <FileSpreadsheet className="w-3 h-3" />
                        {ws.sheet_count} sheets
                      </span>
                      <span className="flex items-center gap-1">
                        <Users className="w-3 h-3" />
                        {ws.task_count} tasks
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Workspace Details */}
          <div className="col-span-8 bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
            {!selectedWorkspace ? (
              <div className="text-center py-20 text-gray-400">
                <Cloud className="w-16 h-16 mx-auto mb-4 opacity-30" />
                <p className="text-lg text-gray-500">Select a workspace to view details</p>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between mb-6">
                  <div>
                    <h2 className="text-xl font-bold text-gray-800">{selectedWorkspace.name}</h2>
                    <p className="text-gray-500 text-sm flex items-center gap-2 mt-1">
                      <Clock className="w-4 h-4" />
                      Last synced: {formatDate(selectedWorkspace.last_synced_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {permissions.canSyncWorkspace && (
                      <>
                        <CooldownNotice seconds={syncCooldown.remaining} />
                        <button
                          onClick={syncWorkspace}
                          disabled={syncing || syncCooldown.active}
                          className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition"
                        >
                          <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                          {syncing ? 'Syncing...' : 'Sync Now'}
                        </button>
                      </>
                    )}
                    {permissions.canConnectSheet && (
                      <button
                        onClick={() => {
                          fetchAllSheets();
                          setShowConnectSheet(true);
                        }}
                        className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition"
                      >
                        <Link2 className="w-4 h-4" />
                        Connect Sheet
                      </button>
                    )}
                    {permissions.canDeleteWorkspace && (
                      <button
                        onClick={() => deleteWorkspace(selectedWorkspace.id)}
                        className="p-2 text-red-500 hover:bg-red-50 rounded-lg transition"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Connected Sheets */}
                <h3 className="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
                  <FileSpreadsheet className="w-5 h-5 text-green-500" />
                  Connected Sheets
                </h3>

                {syncedSheets.length === 0 ? (
                  <div className="text-center py-12 bg-gray-50 rounded-lg text-gray-400">
                    <FileSpreadsheet className="w-10 h-10 mx-auto mb-3 opacity-50" />
                    <p className="text-gray-500">No sheets connected yet</p>
                    <p className="text-sm mt-1 text-gray-400">Connect a Google Sheet to start syncing tasks</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {syncedSheets.map(sheet => (
                      <div key={sheet.id} className="p-4 bg-gray-50 rounded-lg flex items-center justify-between border border-gray-100">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-lg bg-green-100 flex items-center justify-center">
                            <FileSpreadsheet className="w-5 h-5 text-green-600" />
                          </div>
                          <div>
                            <h4 className="font-medium text-gray-800">{sheet.sheet_name}</h4>
                            <p className="text-xs text-gray-500">
                              {sheet.task_count} tasks • Last synced: {formatDate(sheet.last_synced_at)}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-1 rounded text-xs bg-green-100 text-green-700">
                            <Check className="w-3 h-3 inline mr-1" />
                            Synced
                          </span>
                          <button
                            onClick={() => {
                              setEmbeddedSheetId(sheet.sheet_id);
                              setEmbeddedSheetName(sheet.sheet_name);
                              setShowEmbeddedSheet(true);
                            }}
                            className="flex items-center gap-1 px-3 py-1.5 bg-blue-50 text-blue-600 hover:bg-blue-100 rounded-lg text-sm font-medium transition"
                          >
                            <FileSpreadsheet className="w-4 h-4" />
                            View Sheet
                          </button>
                          <a
                            href={`https://docs.google.com/spreadsheets/d/${sheet.sheet_id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded transition"
                            title="Open in new tab"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </a>
                          {permissions.canDeleteWorkspace && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                deleteSyncedSheet(sheet.id);
                              }}
                              className="p-1 text-red-400 hover:text-red-600 hover:bg-red-50 rounded transition"
                              title="Remove synced sheet"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Create Workspace Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl border border-gray-200 p-6 w-full max-w-md shadow-xl">
            <h2 className="text-xl font-bold text-gray-800 mb-4">Connect Workspace</h2>
            <p className="text-gray-500 text-sm mb-4">
              Select a Google Drive folder or create a new one as your workspace root.
            </p>

            <div className="space-y-4">
              {!createNewFolder ? (
                <div>
                  <label className="block text-sm text-gray-700 mb-2">Drive Folder</label>
                  <select
                    value={newFolderId}
                    onChange={(e) => {
                      setNewFolderId(e.target.value);
                      const folder = driveFolders.find(f => f.id === e.target.value);
                      setNewFolderName(folder?.name || '');
                    }}
                    className="w-full bg-white border border-gray-300 rounded-lg px-4 py-2 text-gray-800 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="">Select a folder...</option>
                    {driveFolders.map(folder => (
                      <option key={folder.id} value={folder.id}>{folder.name}</option>
                    ))}
                  </select>

                  <button
                    onClick={() => setCreateNewFolder(true)}
                    className="mt-3 flex items-center gap-2 text-sm text-blue-600 hover:text-blue-700"
                  >
                    <FolderPlus className="w-4 h-4" />
                    Create new folder instead
                  </button>
                </div>
              ) : (
                <div>
                  <label className="block text-sm text-gray-700 mb-2">New Folder Name</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newFolderInput}
                      onChange={(e) => setNewFolderInput(e.target.value)}
                      placeholder="Enter folder name..."
                      className="flex-1 bg-white border border-gray-300 rounded-lg px-4 py-2 text-gray-800 focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      onClick={createDriveFolder}
                      disabled={creatingFolder || !newFolderInput.trim()}
                      className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
                    >
                      {creatingFolder ? 'Creating...' : 'Create'}
                    </button>
                  </div>

                  <button
                    onClick={() => {
                      setCreateNewFolder(false);
                      setNewFolderInput('');
                    }}
                    className="mt-3 text-sm text-gray-500 hover:text-gray-700"
                  >
                    ← Back to folder selection
                  </button>
                </div>
              )}

              {newFolderName && (
                <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-green-700 text-sm">
                  <Check className="w-4 h-4 inline mr-2" />
                  Will create workspace: <strong>{newFolderName}</strong>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => {
                  setShowCreateModal(false);
                  setCreateNewFolder(false);
                  setNewFolderInput('');
                }}
                className="px-4 py-2 text-gray-600 hover:text-gray-800 transition"
              >
                Cancel
              </button>
              <button
                onClick={createWorkspace}
                disabled={!newFolderId}
                className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 transition"
              >
                Connect Workspace
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Connect Sheet Modal */}
      {showConnectSheet && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl border border-gray-200 p-6 w-full max-w-md shadow-xl">
            <h2 className="text-xl font-bold text-gray-800 mb-4">Connect Google Sheet</h2>
            <p className="text-gray-500 text-sm mb-4">
              Select an existing sheet or create a new one to sync as a task database.
            </p>

            <div className="space-y-4">
              {!createNewSheet ? (
                <div>
                  <label className="block text-sm text-gray-700 mb-2">Your Google Sheets</label>
                  <select
                    value={selectedSheetId}
                    onChange={(e) => {
                      setSelectedSheetId(e.target.value);
                      const sheet = allSheets.find(s => s.id === e.target.value);
                      setSelectedSheetName(sheet?.name || '');
                    }}
                    className="w-full bg-white border border-gray-300 rounded-lg px-4 py-2 text-gray-800 focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">Select a sheet...</option>
                    {allSheets.map(sheet => (
                      <option key={sheet.id} value={sheet.id}>{sheet.name}</option>
                    ))}
                  </select>

                  <button
                    onClick={() => setCreateNewSheet(true)}
                    className="mt-3 flex items-center gap-2 text-sm text-blue-600 hover:text-blue-700"
                  >
                    <Plus className="w-4 h-4" />
                    Create new sheet instead
                  </button>
                </div>
              ) : (
                <div>
                  <label className="block text-sm text-gray-700 mb-2">New Sheet Name</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newSheetName}
                      onChange={(e) => setNewSheetName(e.target.value)}
                      placeholder="e.g. Project Tasks"
                      className="flex-1 bg-white border border-gray-300 rounded-lg px-4 py-2 text-gray-800 focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      onClick={createNewSheetInWorkspace}
                      disabled={creatingSheet || !newSheetName.trim()}
                      className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
                    >
                      {creatingSheet ? 'Creating...' : 'Create'}
                    </button>
                  </div>

                  <button
                    onClick={() => {
                      setCreateNewSheet(false);
                      setNewSheetName('');
                    }}
                    className="mt-3 text-sm text-gray-500 hover:text-gray-700"
                  >
                    ← Back to sheet selection
                  </button>
                </div>
              )}

              {selectedSheetName && (
                <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-blue-700 text-sm">
                  <FileSpreadsheet className="w-4 h-4 inline mr-2" />
                  Will connect: <strong>{selectedSheetName}</strong>
                  <br />
                  <span className="text-xs text-blue-600">Columns auto-detected: Title, Status, Priority, Assignee, Due Date</span>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => {
                  setShowConnectSheet(false);
                  setCreateNewSheet(false);
                  setNewSheetName('');
                  setSelectedSheetId('');
                  setSelectedSheetName('');
                }}
                className="px-4 py-2 text-gray-600 hover:text-gray-800 transition"
              >
                Cancel
              </button>
              <button
                onClick={connectSheet}
                disabled={!selectedSheetId}
                className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 transition"
              >
                Connect & Sync
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Embedded Sheet Viewer Modal */}
      {showEmbeddedSheet && embeddedSheetId && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl w-full h-full max-w-7xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gradient-to-r from-green-50 to-emerald-50">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-green-100 flex items-center justify-center">
                  <FileSpreadsheet className="w-5 h-5 text-green-600" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-gray-800">{embeddedSheetName}</h2>
                  <p className="text-xs text-gray-500">Embedded Google Sheet</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={`https://docs.google.com/spreadsheets/d/${embeddedSheetId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition text-sm font-medium"
                >
                  <Maximize2 className="w-4 h-4" />
                  Open Full Screen
                </a>
                <button
                  onClick={() => {
                    setShowEmbeddedSheet(false);
                    setEmbeddedSheetId('');
                    setEmbeddedSheetName('');
                  }}
                  className="p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Embedded Sheet Iframe */}
            <div className="flex-1 bg-gray-100 relative">
              <iframe
                src={`https://docs.google.com/spreadsheets/d/${embeddedSheetId}/edit?rm=minimal`}
                className="w-full h-full border-0"
                title={embeddedSheetName}
                allow="clipboard-write"
              />
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3 border-t border-gray-200 bg-gray-50 flex items-center justify-between">
              <p className="text-xs text-gray-500">
                💡 Tip: Changes made here will sync automatically to your workspace
              </p>
              <button
                onClick={() => {
                  setShowEmbeddedSheet(false);
                  setEmbeddedSheetId('');
                  setEmbeddedSheetName('');
                }}
                className="px-4 py-2 text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-lg transition text-sm"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
