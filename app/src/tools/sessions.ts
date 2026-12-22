/**
 * Each tool's session hook: its state, pricing and windows for the open
 * project. Kept apart from the registry so loading a tool's definition
 * (choices, keys, wording) never pulls in its windows. Only App imports
 * this.
 */
import type { ToolHost, ToolId, ToolSession } from './types';
import { usePaintTool } from './paint/usePaintTool';
import { useWallsTool } from './walls/useWallsTool';
import { useFlooringTool } from './flooring/useFlooringTool';
import { useGcTool } from './gc/useGcTool';
import { useExteriorTool } from './exterior/useExteriorTool';
import { useElectricalTool } from './electrical/useElectricalTool';
import { usePlumbingTool } from './plumbing/usePlumbingTool';
import { useConcreteTool } from './concrete/useConcreteTool';
import { useHvacTool } from './hvac/useHvacTool';

export const TOOL_SESSIONS: Record<ToolId, (host: ToolHost) => ToolSession> = {
  paint: usePaintTool,
  walls: useWallsTool,
  flooring: useFlooringTool,
  gc: useGcTool,
  exterior: useExteriorTool,
  electrical: useElectricalTool,
  plumbing: usePlumbingTool,
  concrete: useConcreteTool,
  hvac: useHvacTool,
};
