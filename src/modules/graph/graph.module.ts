import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Workspace } from '../workspaces/entities/workspace.entity';
import { AgentRun } from '../runs/entities/agent-run.entity';
import { SourceEvidence } from '../evidence/entities/source-evidence.entity';
import { MarketSignal } from '../signals/entities/market-signal.entity';
import { FounderBrief } from '../briefs/entities/founder-brief.entity';
import { IcpProfile } from '../icp/entities/icp-profile.entity';
import { Account } from '../accounts/entities/account.entity';
import { AccountAssessment } from '../accounts/entities/account-assessment.entity';
import { GraphService } from './graph.service';

/**
 * Read-only graph-export module. `GraphService` queries these entities
 * directly (no existing service exposes unpaginated, cross-table reads with
 * full ICP version history), so this module only needs `TypeOrmModule`
 * repositories — no dependency on the feature modules themselves.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Workspace,
      AgentRun,
      SourceEvidence,
      MarketSignal,
      FounderBrief,
      IcpProfile,
      Account,
      AccountAssessment,
    ]),
  ],
  providers: [GraphService],
  exports: [GraphService],
})
export class GraphModule {}
