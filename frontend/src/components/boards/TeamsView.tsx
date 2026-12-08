"use client"

import { memo } from 'react'
import TeamCardGrid from "@/components/teams/TeamCardGrid"

interface TeamsViewProps {
    teams: any[]
    userRole: string
    isResyncing: boolean
    /** Seconds left in the manual-sync cooldown (0 when sync is available). */
    syncCooldownSeconds?: number
    onTeamClick: (team: any) => void
    onCreateTeam: () => void
    onShowTemplate: () => void
    onSyncAll: () => void
}

const TeamsView = memo(({
    teams,
    userRole,
    isResyncing,
    syncCooldownSeconds = 0,
    onTeamClick,
    onCreateTeam,
    onShowTemplate,
    onSyncAll
}: TeamsViewProps) => {
    return (
        <TeamCardGrid
            teams={teams}
            userRole={userRole}
            onTeamClick={onTeamClick}
            onCreateTeam={onCreateTeam}
            onShowTemplate={onShowTemplate}
            onSyncAll={onSyncAll}
            isResyncing={isResyncing}
            syncCooldownSeconds={syncCooldownSeconds}
        />
    )
})

TeamsView.displayName = 'TeamsView'

export default TeamsView
