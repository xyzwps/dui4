use std::collections::HashMap;

use dui4_widgets::NodeRef;

use crate::protocol::{NodeKind, TreeOp};

pub struct RemoteNode {
    pub spec: NodeKind,
    pub parent: Option<u32>,
    pub children: Vec<u32>,
    pub handle: NodeRef,
}

/// Mirror of the TS virtual tree on the Rust side: applies TreeOp incrementally by TS node id.
#[derive(Default)]
pub struct RemoteTree {
    nodes: HashMap<u32, RemoteNode>,
    root: Option<u32>,
}

impl RemoteTree {
    pub fn root(&self) -> Option<u32> {
        self.root
    }

    pub fn get(&self, id: u32) -> Option<&RemoteNode> {
        self.nodes.get(&id)
    }

    pub fn node_ref(&self, id: u32) -> Option<NodeRef> {
        self.nodes.get(&id).map(|n| n.handle.clone())
    }

    pub fn apply(&mut self, op: TreeOp) -> Result<(), String> {
        match op {
            TreeOp::Insert {
                id,
                parent,
                index,
                node,
            } => {
                if self.nodes.contains_key(&id) {
                    return Err(format!("insert: 节点 {id} 已存在"));
                }
                match parent {
                    Some(p) => {
                        let Some(par) = self.nodes.get_mut(&p) else {
                            return Err(format!("insert: 父节点 {p} 不存在"));
                        };
                        let at = (index as usize).min(par.children.len());
                        par.children.insert(at, id);
                    }
                    None => {
                        if self.root.is_some() {
                            return Err("insert: 根节点已存在".into());
                        }
                        self.root = Some(id);
                    }
                }
                self.nodes.insert(
                    id,
                    RemoteNode {
                        spec: node,
                        parent,
                        children: Vec::new(),
                        handle: NodeRef::new(),
                    },
                );
                Ok(())
            }
            TreeOp::Update { id, node } => {
                let Some(n) = self.nodes.get_mut(&id) else {
                    return Err(format!("update: 节点 {id} 不存在"));
                };
                n.spec = node;
                Ok(())
            }
            TreeOp::Remove { id } => {
                let Some(n) = self.nodes.get(&id) else {
                    return Err(format!("remove: 节点 {id} 不存在"));
                };
                let parent = n.parent;
                match parent {
                    Some(p) => {
                        if let Some(par) = self.nodes.get_mut(&p) {
                            par.children.retain(|&c| c != id);
                        }
                    }
                    None => self.root = None,
                }
                let mut stack = vec![id];
                while let Some(cur) = stack.pop() {
                    if let Some(n) = self.nodes.remove(&cur) {
                        stack.extend(n.children);
                    }
                }
                Ok(())
            }
            TreeOp::Move { id, parent, index } => {
                if !self.nodes.contains_key(&id) {
                    return Err(format!("move: 节点 {id} 不存在"));
                }
                if let Some(p) = parent {
                    if !self.nodes.contains_key(&p) {
                        return Err(format!("move: 父节点 {p} 不存在"));
                    }
                    if self.is_descendant(p, id) {
                        return Err("move: 不能把节点移进自己的子树".into());
                    }
                }
                let old_parent = self.nodes[&id].parent;
                match old_parent {
                    Some(p) => {
                        if let Some(par) = self.nodes.get_mut(&p) {
                            par.children.retain(|&c| c != id);
                        }
                    }
                    None => self.root = None,
                }
                match parent {
                    Some(p) => {
                        let par = self.nodes.get_mut(&p).expect("parent checked");
                        let at = (index as usize).min(par.children.len());
                        par.children.insert(at, id);
                    }
                    None => self.root = Some(id),
                }
                self.nodes.get_mut(&id).expect("node checked").parent = parent;
                Ok(())
            }
        }
    }

    /// Whether `node` is in `ancestor`'s subtree (including itself).
    fn is_descendant(&self, mut node: u32, ancestor: u32) -> bool {
        loop {
            if node == ancestor {
                return true;
            }
            match self.nodes.get(&node).and_then(|n| n.parent) {
                Some(p) => node = p,
                None => return false,
            }
        }
    }
}
